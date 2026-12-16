import vehicle from "../../data/vehicle.json";
import tuning from "../../data/tuning.json";
import { smoothRamp, type Experiment } from "./experiments";
import { buildLattice, STATE_STRIDE, type VoxelGrid } from "./lattice";
import { materialById, materialByName, setSheetMaterial, SHEET_IDS, type Material } from "./materials";
import { defaultParams } from "./params";

// The vehicle shell scene (things in action, started 2026-12-16): a car body
// driven nose first into a solid wall. Like the helmet, nothing here reads a
// curve: the voxels' own bonds bend, crush and crack. Pure: no DOM.
//
// Lattice axes: y runs from the nose (0) to the tail, x is up, z is across.
// The solver's floor is the wall, so the car stands on its nose and the view
// lays it on its wheels.

export const VEHICLE = vehicle;
const [FRONT, CABIN, ENGINE] = SHEET_IDS;

/** A wall voxel is far thicker than car sheet, so it stands for a sheet of
 *  the real thickness: stiffness, strength and mass are shared out over the
 *  wall's depth. fold: a folding sheet carries only part of its squash
 *  strength. flex: the bonds are made softer, never weaker, so that they
 *  yield at no less than this strain; a crash is settled by strength, and
 *  real metal's tiny yield strain would need far slower pushing. */
export function sheetOf(m: Material, share: number, fold: number): Material {
  const strength = share * fold;
  const top = Math.min(m.yield, m.compressive) * strength;
  return {
    ...m,
    E: Math.min(m.E * share, top / 1000 / vehicle.flex),
    yield: m.yield * strength,
    uts: m.uts * strength,
    compressive: m.compressive * strength,
    density: m.density * share,
  };
}

/** The car's voxels, nose down: a closed nose box, a taller cabin behind it
 *  with window openings, and the engine behind the bumper, fixed to the
 *  bulkhead. h: voxel size, m. */
export function vehicleGrid(h: number = vehicle.h): VoxelGrid & { bulkhead: number } {
  const b = vehicle.body, w = vehicle.wall, e = vehicle.engine;
  const v = (m: number) => Math.round(m / h);
  const nz = v(b.width), nose = v(b.nose), nx = v(b.cabinHeight), ny = nose + v(b.cabin);
  const noseTop = v(b.noseHeight), sill = v(b.sill), pillar = Math.max(1, v(b.pillar));
  const cells = new Uint8Array(nx * ny * nz);
  const put = (x: number, y: number, z: number, id: number) => { cells[x + nx * (y + ny * z)] = id; };
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const side = z < w || z >= nz - w;
        if (y < nose) {
          if (x < noseTop && (side || y < w || x < w || x >= noseTop - w)) put(x, y, z, FRONT);
          continue;
        }
        const yc = y - nose, end = yc < w || y >= ny - w;
        if (!(side || end || x < w || x >= nx - w)) continue;
        // Openings above the sill: side windows between the pillars, with
        // one pillar in the middle, and the windscreen.
        const high = x >= sill && x < nx - Math.max(w, pillar / 2);
        const len = ny - nose, mid = Math.abs(yc - (len - 1) / 2) < pillar / 2;
        if (high && side && !mid && yc >= pillar && yc < len - pillar) continue;
        if (high && yc < w && z >= pillar && z < nz - pillar) continue;
        put(x, y, z, CABIN);
      }
  const el = v(e.length), eh = v(e.height), ew = v(e.width);
  const x0 = Math.round((noseTop - eh) / 2), z0 = Math.round((nz - ew) / 2);
  for (let z = z0; z < z0 + ew; z++) for (let y = nose - el; y < nose; y++) for (let x = x0; x < x0 + eh; x++) put(x, y, z, ENGINE);
  return { nx, ny, nz, cells, bulkhead: nose };
}

export interface VehicleState {
  /** Energy the car arrives with, J, and what it still has. */
  energy: number;
  energyLeft: number;
  result: "driving" | "stopped";
  /** The deceleration now and at worst, in g. */
  g: number;
  peak: number;
  /** The worst if nothing crumpled, g. */
  rigid: number;
  /** How far the car has travelled since it touched the wall, mm. */
  stopping: number;
  /** Share of the cabin's length lost, now and at worst. */
  intrusion: number;
  /** The whole car went flat: the tail reached the engine on the wall. */
  flat: boolean;
  /** Mass of the bare shell and of the whole car, kg. */
  shellMass: number;
  mass: number;
  /** How far the tail has moved, lattice units. */
  travel: number;
  /** First row of the cabin, lattice units. */
  bulkhead: number;
  size: [number, number, number];
}

export interface VehicleOptions {
  materialId: number;
  /** Sheet thickness of the nose and of the cabin, mm. */
  front: number;
  cabin: number;
  /** km/h */
  speed: number;
  /** Tests only: a coarser car, m per voxel, to run in seconds. */
  h?: number;
}

export type VehicleExperiment = Experiment & { vehicle: VehicleState };

/** The crash. As on the drop tower and the helmet rig, a real crash is far
 *  too fast for the solver, so the car's tail is pushed at the wall slowly
 *  and the rig counts energy: the car arrives with half m v squared, and the
 *  wall's push takes that away. The push over the car's weight is its
 *  deceleration in g, which the belted driver shares. The load is read at
 *  the wall, not at the tail: part of what it takes to push the tail is the
 *  solver's own damping. Wall, engine and belts give a little even when the
 *  body does not (stiffness), which sets the worst any car can suffer.
 *  Samples: how far the car has travelled since it touched, mm, against its
 *  deceleration, g. */
export function vehicleTest(o: VehicleOptions): VehicleExperiment {
  const h = o.h ?? vehicle.h;
  const m = materialById(o.materialId);
  const depth = vehicle.wall * h * 1000;
  setSheetMaterial(FRONT, sheetOf(m, o.front / depth, vehicle.fold));
  setSheetMaterial(CABIN, sheetOf(m, o.cabin / depth, vehicle.fold));
  setSheetMaterial(ENGINE, sheetOf(materialByName(vehicle.engine.material), vehicle.engine.share, 1));
  const grid = vehicleGrid(h);
  const { ny } = grid;
  // The tail is driven: the mass of the car behind the nose pushes there.
  const L = buildLattice(grid, h, (_x, y) => (y >= ny - vehicle.wall ? 1 : 0));
  const params = defaultParams();
  params.floorY = -0.5;
  params.globalDamping = vehicle.damping;

  let shell = 0;
  const bulk: number[] = [];
  for (let i = 0; i < L.n; i++) {
    const id = L.nodeU[i * 4]!, y = L.cell[i * 3 + 1]!;
    if (id !== ENGINE) shell += materialById(id).density * h ** 3;
    if (y === grid.bulkhead) bulk.push(i);
  }
  const mass = vehicle.kit + shell;
  const W = mass * tuning.gravity, K = vehicle.stiffness;
  const E0 = 0.5 * mass * (o.speed / 3.6) ** 2;
  const length = ny - vehicle.wall - grid.bulkhead;

  const detached = new Uint8Array(L.n);
  let step = 0, last = 0, touched = -1, work = 0, v = 0, still = 0;
  const state: VehicleState = {
    energy: E0, energyLeft: E0, result: "driving", g: 0, peak: 0,
    rigid: Math.sqrt(2 * K * E0) / W,
    stopping: 0, intrusion: 0, flat: false, shellMass: shell, mass, travel: 0,
    bulkhead: grid.bulkhead, size: [grid.nx, ny, grid.nz],
  };
  const exp: VehicleExperiment = {
    kind: "vehicle",
    lattice: L,
    vehicle: state,
    maxBatch: 25,
    release: "free",
    specimen: { area: grid.nx * grid.nz * h * h, volume: L.n * h ** 3 },
    done: false,
    next() {
      v = state.result === "driving" ? vehicle.push * (vehicle.h / h) * smoothRamp(++step, vehicle.ramp) : v * 0.97;
      state.travel += v * params.dt;
      params.group1Vel = [0, -v, 0];
      if (state.result === "stopped" && ++still > vehicle.rest) exp.done = true;
      return params;
    },
    read(out) {
      // Bulkhead that has broken off protects nobody: that part is all lost.
      let lost = 0;
      for (const i of bulk) lost += detached[i] ? length : L.state[i * STATE_STRIDE + 1]! - grid.bulkhead + state.travel;
      state.intrusion = Math.max(state.intrusion, Math.min(1, lost / bulk.length / length));
      if (state.result === "stopped") return { strain: state.stopping, stress: 0 };
      let F = 0;
      // What the wall pushes back with (the tail is driven, never on the wall).
      for (let i = 0; i < L.n; i++) if (!detached[i] && L.nodeU[i * 4 + 1] === 0) F += out[i * 4 + 1]!;
      if (touched < 0 && F > 0) touched = last;
      state.stopping = (state.travel - Math.max(0, touched)) * h * 1000;
      work += F * (state.travel - last) * h;
      last = state.travel;
      const left = Math.max(0, E0 - work);
      const most = Math.sqrt(2 * K * left);
      // Nothing left to crush but the engine: the tail hits it, hard.
      state.flat = ny - state.travel <= vehicle.engine.length / h + 2 * vehicle.wall;
      if (state.flat) state.intrusion = 1;
      if (state.flat || F >= most) { F = most; state.result = "stopped"; }
      state.energyLeft = state.result === "stopped" ? 0 : left;
      state.g = F / W;
      state.peak = Math.max(state.peak, state.g);
      return { strain: state.stopping, stress: state.g };
    },
    detach(nodes) { for (const i of nodes) detached[i] = 1; },
  };
  return exp;
}
