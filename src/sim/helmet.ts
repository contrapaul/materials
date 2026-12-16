import helmet from "../../data/helmet.json";
import tuning from "../../data/tuning.json";
import { smoothRamp, type Experiment } from "./experiments";
import { buildLattice, MAT_STRIDE, type Lattice, type VoxelGrid } from "./lattice";
import { materialById, materialByName } from "./materials";
import { defaultParams } from "./params";

// The helmet scene (things in action, started 2026-12-15): a helmet dropped
// crown down onto a flat steel anvil with a head inside it, as the standard
// tests do. Like the bridge, nothing here reads a curve: the voxels' own
// bonds crush, bend and crack. Pure: no DOM.

export const HELMET = helmet;
/** Width of the helmet with the thickest liner, voxels. */
export const HELMET_MAX_SIZE = helmetGrid(1, 1, Math.max(...helmet.thicknesses)).nx;

/** The helmet's voxels, crown down: a bowl around the head, the liner
 *  inside and the shell outside, open at the top. A liner 0 voxels thick
 *  leaves the shell on the head. The head's centre is the middle cell of x
 *  and z, at y = (nx - 1) / 2. */
export function helmetGrid(shellId: number, linerId: number, thickness: number, radius: number = helmet.head.radius): VoxelGrid {
  const inner = radius + 0.5;
  const mid = inner + thickness, outer = mid + helmet.shell;
  const c = Math.ceil(outer) - 1;
  const n = 2 * c + 1, ny = c + helmet.rim + 1;
  const cells = new Uint8Array(n * ny * n);
  for (let z = 0; z < n; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < n; x++) {
        const d = Math.hypot(x - c, y - c, z - c);
        if (d >= inner && d < outer) cells[x + n * (y + ny * z)] = d < mid ? linerId : shellId;
      }
  return { nx: n, ny, nz: n, cells };
}

/** Foam bond rules (data/helmet.json foam) for a material in this lattice. */
export function foamRules(L: Lattice, id: number) {
  const m = materialById(id);
  const { crush, harden, tear } = helmet.foam;
  const strain = (m.compressive / (m.E * 1000)) * crush;
  const o = id * MAT_STRIDE;
  L.mats[o + 1] = strain; // tension yield
  L.mats[o + 2] = strain * harden;
  L.mats[o + 3] = tear;
  L.mats[o + 4] = strain; // compression yield
  L.mats[o + 5] = 2; // never crushed through
  L.mats[o + 7] = 0; // a tear does not run
}

export interface HelmetState {
  /** Energy the head arrives with, J, and what it still has. */
  energy: number;
  energyLeft: number;
  result: "falling" | "stopped";
  /** The head's deceleration now and at worst, in g. */
  g: number;
  peak: number;
  /** The worst for the same drop with no helmet, g. */
  bare: number;
  /** The head went through the liner's whole depth and hit something solid. */
  bottomed: boolean;
  /** How far the head has travelled since it touched the helmet, mm. */
  stopping: number;
  /** The helmet's mass, g. */
  mass: number;
  /** The head: [x, y, z, radius], lattice units. */
  head: [number, number, number, number];
}

export interface HelmetOptions {
  /** Shell material. */
  materialId: number;
  /** A name in HELMET.liners; "none" leaves the shell on the head. */
  liner: string;
  /** Liner thickness, voxels. */
  thickness: number;
  /** Drop height, m. */
  height: number;
  /** Tests only: a smaller head, voxels, to run in seconds. */
  radius?: number;
}

export type HelmetExperiment = Experiment & { helmet: HelmetState };

/** The drop. A real hit is far too fast for the solver (mass scaling, see
 *  impactTest), so as on the drop tower the head (a rigid ball) is pushed
 *  in slowly and the rig counts energy: the head arrives with m g H, and
 *  the helmet's push on it takes that away. The push over the head's
 *  weight is its deceleration in g, which is what helmet standards limit.
 *  The head itself gives a little (head.stiffness), so part of the energy
 *  goes into it: that sets what a bare head suffers and stops any helmet,
 *  however hard, from doing much worse. When the liner is packed flat the
 *  head stops on the anvil with all the energy it has left. Samples: the
 *  head's travel since it touched, mm, against its deceleration, g. */
export function helmetTest(o: HelmetOptions): HelmetExperiment {
  const { h, head, foam } = helmet;
  const radius = o.radius ?? head.radius;
  const lined = o.liner !== "none";
  const linerId = lined ? materialByName(o.liner).id : o.materialId;
  const grid = helmetGrid(o.materialId, linerId, lined ? o.thickness : 0, radius);
  const L = buildLattice(grid, h);
  const isFoam = lined && foam.names.includes(o.liner);
  if (isFoam) foamRules(L, linerId);
  const params = defaultParams();
  params.floorY = -0.5; // the crown touches the anvil
  params.plasticVolume = isFoam ? 0 : params.plasticVolume;
  const c = (grid.nx - 1) / 2;
  const W = head.mass * tuning.gravity, K = head.stiffness;
  const E0 = W * o.height;
  const startY = c + 0.5;
  // How far above the anvil the head's lowest point can get.
  const solid = params.floorY + helmet.shell + (isFoam ? o.thickness * (1 - foam.packed) : 0);

  let mass = 0;
  for (let i = 0; i < L.n; i++) mass += materialById(L.nodeU[i * 4]!).density * h ** 3;
  const detached = new Uint8Array(L.n);
  let step = 0, travel = 0, last = 0, touched = -1, work = 0, v = 0, still = 0;
  const state: HelmetState = {
    energy: E0,
    energyLeft: E0,
    result: "falling",
    g: 0,
    peak: 0,
    bare: Math.sqrt(2 * K * E0) / W,
    bottomed: false,
    stopping: 0,
    mass: mass * 1000,
    head: [c, startY, c, radius],
  };
  const exp: HelmetExperiment = {
    kind: "helmet",
    lattice: L,
    helmet: state,
    maxBatch: 25,
    release: "free",
    specimen: { area: Math.PI * (radius * h) ** 2, volume: L.n * h ** 3 },
    done: false,
    next() {
      // Stopped: ease to rest, then let the helmet settle.
      v = state.result === "falling" ? helmet.push * smoothRamp(++step, helmet.ramp) : v * 0.97;
      travel += v * params.dt;
      if (state.result === "stopped" && ++still > helmet.rest) exp.done = true;
      state.head[1] = startY - travel;
      params.sphere = [...state.head];
      return params;
    },
    read(out) {
      if (state.result === "stopped") return { strain: state.stopping, stress: 0 };
      let F = 0;
      for (let i = 0; i < L.n; i++) if (!detached[i]) F += out[i * 4 + 2]!;
      F = Math.max(0, F);
      if (touched < 0 && F > 0) touched = last;
      if (touched >= 0) state.stopping = (travel - touched) * h * 1000;
      work += F * (travel - last) * h;
      last = travel;
      const left = Math.max(0, E0 - work);
      // Most the head can be pushed with the energy it has left: all of it
      // gone into the head itself.
      const most = Math.sqrt(2 * K * left);
      state.bottomed = state.head[1] - radius <= solid;
      if (state.bottomed || F >= most) {
        F = most;
        state.result = "stopped";
      }
      state.energyLeft = state.result === "stopped" ? 0 : left;
      state.g = F / W;
      state.peak = Math.max(state.peak, state.g);
      return { strain: state.stopping, stress: state.g };
    },
    detach(nodes) { for (const i of nodes) detached[i] = 1; },
  };
  return exp;
}
