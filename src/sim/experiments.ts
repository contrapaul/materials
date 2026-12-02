import { boxGrid, buildLattice, MAT_STRIDE, SLOT_COUNT, STATE_STRIDE, type Lattice, type VoxelGrid } from "./lattice";
import { defaultParams, type StepParams } from "./params";
import tuning from "../../data/tuning.json";
import type { BenchKind } from "../core/types";
import { materialById, type Material } from "./materials";
import { resistance } from "./electric";

// The test rigs. Each owns a lattice and drives it one step at a time:
// next() returns the parameters for the coming step and moves the machine;
// read() turns the solver's out buffer into a point on the graph.

/** One point on a rig's graph: strain is the x axis, stress the y axis.
 *  Their units depend on the rig (see SAMPLE_UNITS):
 *  tensile and press: strain as a fraction, stress in MPa (positive in
 *  tension for the tensile tester, in compression for the press).
 *  impact: strain is the striker's travel in mm, stress its load in kN,
 *  so the area under the curve is energy in joules.
 *  hardness: strain is the indenter's depth in mm, stress the mean
 *  pressure under it in MPa.
 *  scale: strain is time in s, stress the force on the pan in N.
 *  furnace: strain is time in s, stress the temperature at the block's
 *  centre in C.
 *  expansion: strain is the bar's mean temperature rise in K, stress how
 *  much longer it has grown in mm.
 *  hotplate: strain is time in s, stress the temperature at the
 *  thermometer three quarters of the way up the bar in C.
 *  multimeter: one sample, strain 0, stress the resistance in ohms. */
export interface Sample {
  strain: number;
  stress: number;
}

/** Axis units per rig, for graph labels and readouts. */
export const SAMPLE_UNITS: Record<BenchKind, { x: string; y: string }> = {
  tensile: { x: "strain", y: "MPa" },
  press: { x: "strain", y: "MPa" },
  impact: { x: "mm", y: "kN" },
  hardness: { x: "mm", y: "MPa" },
  scale: { x: "s", y: "N" },
  furnace: { x: "s", y: "°C" },
  expansion: { x: "K", y: "mm" },
  hotplate: { x: "s", y: "°C" },
  multimeter: { x: "", y: "ohm" },
};

export interface Experiment {
  kind: BenchKind;
  lattice: Lattice;
  /** Specimen size in SI units, for the readouts in results.ts. area (m2):
   *  what the stress is measured over: the gauge cross-section (tensile),
   *  the block's top (press), the bar behind the notch (impact), the
   *  indenter face (hardness), the cube's base (scale), the bar's
   *  cross-section (expansion, hotplate, multimeter). volume (m3): the
   *  whole specimen. length (m): what a reading per length is over: the
   *  distance between the fixed end and the gauge (expansion), between the
   *  held hot and cold rows (hotplate), between the probes (multimeter). */
  specimen: { area: number; volume: number; length?: number };
  /** Most steps between readings, for rigs whose peak can come and go
   *  between two readings (a brittle block cracking). Unset: no limit. */
  maxBatch?: number;
  next(): StepParams;
  read(out: Float32Array): Sample;
  done: boolean;
}

export interface TensileOptions {
  materialId: number;
  /** Cross-section in voxels (square). */
  width: number;
  /** Gauge length in voxels, between the grips. */
  length: number;
  /** Rows of voxels held by each grip. */
  grip?: number;
  /** Dog-bone shoulders: extra voxels on each side of the gauge section at
   *  the grips, narrowing over the same number of rows. 0 (the default) is a plain bar.
   *  Tried as the default on 2026-12-02: steel still broke at the first
   *  gauge row (next to the shoulder instead of the grip) and peaked higher,
   *  so it stays opt-in. See PLAN.md open question 2. */
  shoulder?: number;
  /** Voxel size in metres. */
  h?: number;
  /** Strain per simulated second. */
  strainRate?: number;
  /** Stop at this strain. */
  maxStrain?: number;
  /** Steps over which the crosshead eases up to full speed. */
  rampSteps?: number;
}

/** 0 to 1 over n steps with zero slope at both ends; 1 when n is 0. */
export function smoothRamp(step: number, n: number): number {
  if (step >= n) return 1;
  const t = step / n;
  return t * t * (3 - 2 * t);
}

/** A square bar on the y axis with wider square ends: grip rows at full
 *  width, then a taper of sh rows down to the gauge width. */
export function dogBoneGrid(width: number, length: number, grip: number, sh: number, materialId: number): VoxelGrid {
  const nx = width + 2 * sh;
  const ny = length + 2 * (grip + sh);
  const cells = new Uint8Array(nx * ny * nx);
  for (let y = 0; y < ny; y++) {
    const fromEnd = Math.min(y, ny - 1 - y);
    // Extra half-width at this row: sh in the grips, shrinking 1 per row in the taper.
    const extra = Math.max(0, Math.min(sh, grip + sh - fromEnd));
    const lo = sh - extra, hi = sh + width + extra;
    for (let z = lo; z < hi; z++) for (let x = lo; x < hi; x++) cells[x + nx * (y + ny * z)] = materialId;
  }
  return { nx, ny, nz: nx, cells };
}

/** A square bar standing on the y axis. The bottom grip holds still, the top
 *  grip (the crosshead) pulls up at a steady rate. */
export function tensileTest(o: TensileOptions): Experiment {
  const grip = o.grip ?? 3;
  const h = o.h ?? 0.001;
  const sh = o.shoulder ?? 0;
  const end = grip + sh; // rows from each end that are not gauge section
  const ny = o.length + 2 * end;
  const lattice = buildLattice(dogBoneGrid(o.width, o.length, grip, sh, o.materialId), h, (_x, y) =>
    y < grip ? 1 : y >= ny - grip ? 2 : 0,
  );
  const rate = o.strainRate ?? 0.02;
  const maxStrain = o.maxStrain ?? 0.5;
  const area = o.width * o.width * h * h;
  const params = defaultParams();
  const speed = rate * o.length;
  const rampSteps = o.rampSteps ?? tuning.rampSteps;
  let stepCount = 0;
  let disp = 0;
  const exp: Experiment = {
    kind: "tensile",
    lattice,
    specimen: { area, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      // Ease in: starting at full speed sends a jolt down the bar that
      // yields the rows next to the moving grip before the rest is loaded.
      const v = speed * smoothRamp(++stepCount, rampSteps);
      params.group2Vel = [0, v, 0];
      disp += v * params.dt;
      if (disp / o.length >= maxStrain) exp.done = true;
      return params;
    },
    read(out) {
      let fy = 0;
      const { nodeU, n } = lattice;
      for (let i = 0; i < n; i++) if (nodeU[i * 4 + 1] === 2) fy += out[i * 4 + 1];
      return { strain: disp / o.length, stress: -fy / area / 1e6 };
    },
  };
  return exp;
}

export interface PressOptions {
  materialId: number;
  /** Block size in voxels. */
  size: [number, number, number];
  h?: number;
  /** Squash as a fraction of the height before the platen lifts off. */
  squash?: number;
  /** Strain per simulated second. */
  strainRate?: number;
}

/** A block on the anvil, squashed by a platen coming down, then released. */
export function pressTest(o: PressOptions): Experiment {
  const h = o.h ?? 0.002;
  const [nx, ny, nz] = o.size;
  const lattice = buildLattice(boxGrid(nx, ny, nz, o.materialId), h);
  const params = defaultParams();
  params.floorY = -0.5; // the bottom cubes just touch the anvil
  const top = ny - 1;
  const speed = (o.strainRate ?? 0.05) * ny;
  const squash = o.squash ?? 0.4;
  let travel = -0.05 * ny; // start a little above the block
  let dir = 1;
  let step = 0;
  const area = nx * nz * h * h;
  const exp: Experiment = {
    kind: "press",
    lattice,
    maxBatch: 25,
    specimen: { area, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      // Ease in, as the tensile crosshead does: arriving at full speed
      // gave a spike at zero strain.
      travel += dir * speed * smoothRamp(++step, tuning.rampSteps) * params.dt;
      if (travel / ny >= squash) dir = -1;
      if (dir < 0 && travel < -0.1 * ny) exp.done = true;
      params.platenY = top + 0.5 - travel;
      return params;
    },
    read(out) {
      let f = 0;
      const { nodeU, n } = lattice;
      for (let i = 0; i < n; i++) if (nodeU[i * 4 + 1] === 0) f += out[i * 4];
      return { strain: Math.max(0, travel / ny), stress: f / area / 1e6 };
    },
  };
  return exp;
}

/** Height of the block now, in voxels (top of the highest cube minus the floor). */
export function blockHeight(lattice: Lattice): number {
  let top = -Infinity;
  for (let i = 0; i < lattice.n; i++) top = Math.max(top, lattice.state[i * STATE_STRIDE + 1]);
  return top + 0.5;
}

export interface ImpactOptions {
  materialId: number;
  /** Bar size in voxels: length (x), height (y, the striker's direction), depth (z). */
  size?: [number, number, number];
  /** Notch depth in voxels, cut across the bottom face at mid-span. */
  notch?: number;
  /** Distance between the two supports, voxels. */
  span?: number;
  h?: number;
  /** Striker speed, voxels per simulated second. */
  speed?: number;
  /** Stop when the striker has travelled this far, voxels. */
  maxTravel?: number;
}

/** A notched bar on two supports, struck at mid-span on the face opposite
 *  the notch (Charpy layout). The striker is driven down at a steady speed
 *  instead of swinging: the solver's mass scaling makes a real swing far
 *  too slow, and the energy absorbed is the area under load against travel
 *  either way. Group 1: the two support lines. Group 2: the striker face. */
export function impactTest(o: ImpactOptions): Experiment {
  const [nx, ny, nz] = o.size ?? [22, 4, 4];
  const h = o.h ?? 0.0025;
  const notch = o.notch ?? 1;
  const span = o.span ?? 16;
  const c0 = Math.floor(nx / 2) - 1, c1 = c0 + 1; // the two mid-span columns
  const s0 = c1 - span / 2, s1 = c0 + span / 2;
  const cells = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) if (!(y < notch && (x === c0 || x === c1))) cells[x + nx * (y + ny * z)] = o.materialId;
  const lattice = buildLattice({ nx, ny, nz, cells }, h, (x, y) =>
    y === 0 && (x === s0 || x === s1) ? 1 : y === ny - 1 && (x === c0 || x === c1) ? 2 : 0,
  );
  const params = defaultParams();
  const speed = o.speed ?? 1;
  const maxTravel = o.maxTravel ?? 2 * ny;
  let step = 0, travel = 0, peak = 0, peakTravel = 0;
  const exp: Experiment = {
    kind: "impact",
    lattice,
    maxBatch: 25,
    specimen: { area: (ny - notch) * nz * h * h, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      const v = speed * smoothRamp(++step, tuning.rampSteps);
      params.group2Vel = [0, -v, 0];
      travel += v * params.dt;
      if (travel >= maxTravel) exp.done = true;
      return params;
    },
    read(out) {
      let fy = 0;
      const { nodeU, n } = lattice;
      for (let i = 0; i < n; i++) if (nodeU[i * 4 + 1] === 2) fy += out[i * 4 + 1];
      const kN = fy / 1000;
      if (kN > peak) { peak = kN; peakTravel = travel; }
      // Broken: the load has fallen away well after the peak.
      if (peak > 0 && kN < 0.02 * peak && travel > peakTravel + 1) exp.done = true;
      return { strain: travel * h * 1000, stress: kN };
    },
  };
  return exp;
}

export interface HardnessOptions {
  materialId: number;
  /** Block size in voxels. */
  size?: [number, number, number];
  /** Indenter face in voxels (square), pressed into the middle of the top. */
  indenter?: number;
  h?: number;
  /** Indenter speed, voxels per simulated second. */
  speed?: number;
  /** Stop at this depth, voxels. */
  maxDepth?: number;
}

/** A block held on its bottom face, with a small square of its top face
 *  pushed in at a steady speed. The solver has no contact between separate
 *  bodies, so the indenter is that square of the specimen itself (group 2).
 *  The reading is the mean pressure under it, which for a metal is about
 *  three times its yield strength (a Meyer hardness). */
export function hardnessTest(o: HardnessOptions): Experiment {
  const [nx, ny, nz] = o.size ?? [10, 6, 10];
  const h = o.h ?? 0.001;
  const a = o.indenter ?? 2;
  const x0 = Math.floor((nx - a) / 2), z0 = Math.floor((nz - a) / 2);
  const lattice = buildLattice(boxGrid(nx, ny, nz, o.materialId), h, (x, y, z) =>
    y === 0 ? 1 : y === ny - 1 && x >= x0 && x < x0 + a && z >= z0 && z < z0 + a ? 2 : 0,
  );
  const params = defaultParams();
  const speed = o.speed ?? 0.5;
  const maxDepth = o.maxDepth ?? 0.4;
  const area = a * a * h * h;
  let step = 0, depth = 0;
  const exp: Experiment = {
    kind: "hardness",
    lattice,
    maxBatch: 10,
    specimen: { area, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      const v = speed * smoothRamp(++step, tuning.rampSteps);
      params.group2Vel = [0, -v, 0];
      depth += v * params.dt;
      if (depth >= maxDepth) exp.done = true;
      return params;
    },
    read(out) {
      let fy = 0;
      const { nodeU, n } = lattice;
      for (let i = 0; i < n; i++) if (nodeU[i * 4 + 1] === 2) fy += out[i * 4 + 1];
      return { strain: depth * h * 1000, stress: fy / area / 1e6 };
    },
  };
  return exp;
}

export interface ScaleOptions {
  materialId: number;
  /** Cube edge in voxels. */
  size?: number;
  h?: number;
  /** Simulated seconds to let the block settle. */
  seconds?: number;
}

/** Strain a block's own weight must cause before the solver can carry it.
 *  A 3 cm steel cube squashes about 1e-8 under its weight, below what
 *  32-bit positions can hold, so its upper layers would never press down. */
const SCALE_STRAIN = 1e-4;

/** A cube set down on the pan. The reading is the pan's push on the cube,
 *  which settles to its weight: gravity uses each node's true mass. For
 *  stiff materials gravity is raised (as in a centrifuge) until the block's
 *  self-weight strain reaches SCALE_STRAIN, and the reading is divided by
 *  the same factor, so it is still the weight under normal gravity. */
export function scaleTest(o: ScaleOptions): Experiment {
  const n = o.size ?? 6;
  const h = o.h ?? 0.005;
  const m = materialById(o.materialId);
  const lattice = buildLattice(boxGrid(n, n, n, o.materialId), h);
  const params = defaultParams();
  const g = tuning.gravity;
  const boost = Math.max(1, (SCALE_STRAIN * m.E * 1e9) / (m.density * g * n * h));
  params.gravity = [0, -g * boost, 0];
  params.floorY = -0.5; // the bottom cubes just touch the pan
  const steps = Math.round((o.seconds ?? 1) / params.dt);
  let step = 0;
  const exp: Experiment = {
    kind: "scale",
    lattice,
    specimen: { area: n * n * h * h, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      if (++step >= steps) exp.done = true;
      return params;
    },
    read(out) {
      let f = 0;
      for (let i = 0; i < lattice.n; i++) f += out[i * 4 + 1];
      return { strain: step * params.dt, stress: f / boost };
    },
  };
  return exp;
}

// P4: heat and electrics. The heat field runs in the solver beside the
// motion (StepParams.heatDt); these rigs set its sources.

/** The largest heat step that stays stable for every material in the
 *  lattice, s: tuning.heatSafety times the explicit limit h2 rho c / 6 k,
 *  with the air exchange through open faces counted as more conduction. */
export function stableHeatDt(lattice: Lattice, envRate = 0): number {
  const { h, mats, nodeU, n } = lattice;
  let dt = Infinity;
  const seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    const id = nodeU[i * 4]!;
    if (seen.has(id)) continue;
    seen.add(id);
    const o = id * MAT_STRIDE;
    dt = Math.min(dt, (mats[o + 11]! * h * h) / (6 * mats[o + 10]! + 6 * envRate * h));
  }
  return tuning.heatSafety * dt;
}

/** Mean temperature of the whole specimen, C. */
export function meanTemperature(lattice: Lattice): number {
  let t = 0;
  for (let i = 0; i < lattice.n; i++) t += lattice.state[i * STATE_STRIDE + 9]!;
  return lattice.n ? t / lattice.n : tuning.roomTemp;
}

/** Mean temperature of the nodes whose grid coordinate on axis (0 x, 1 y,
 *  2 z) is index, C. NaN when there are none. */
export function layerTemperature(lattice: Lattice, axis: 0 | 1 | 2, index: number): number {
  let t = 0, c = 0;
  for (let i = 0; i < lattice.n; i++) {
    if (lattice.cell[i * 3 + axis] !== index) continue;
    t += lattice.state[i * STATE_STRIDE + 9]!;
    c++;
  }
  return t / c;
}

/** Heat flowing out of the nodes held with a heat tag into the rest, W
 *  (negative when heat flows in). Same conductances as the solver. */
export function heatFlow(lattice: Lattice, tag: 1 | 2): number {
  const { n, h, nbr, nodeU, mats, state } = lattice;
  let w = 0;
  for (let i = 0; i < n; i++) {
    if (nodeU[i * 4 + 3] !== tag) continue;
    const ki = mats[nodeU[i * 4]! * MAT_STRIDE + 10]!;
    for (let s = 0; s < 6; s++) {
      const j = nbr[i * SLOT_COUNT + s]!;
      if (j < 0 || nodeU[j * 4 + 3] === tag) continue;
      const kj = mats[nodeU[j * 4]! * MAT_STRIDE + 10]!;
      w += ((2 * ki * kj) / (ki + kj)) * h * (state[i * STATE_STRIDE + 9]! - state[j * STATE_STRIDE + 9]!);
    }
  }
  return w;
}

/** Fraction of the nodes at or above their material's melting point. */
export function meltedFraction(lattice: Lattice): number {
  let m = 0;
  for (let i = 0; i < lattice.n; i++) {
    if (lattice.state[i * STATE_STRIDE + 9]! >= lattice.mats[lattice.nodeU[i * 4]! * MAT_STRIDE + 9]!) m++;
  }
  return lattice.n ? m / lattice.n : 0;
}

/** Simulated seconds for a lumped block to close most of the gap to its
 *  surroundings: rho c V / (h_air A), plus the time for heat to reach its
 *  middle. Used to size each rig's heat step so it heats over many
 *  motion steps (a jump in temperature is a jolt to the lattice). */
function heatingTime(m: Material, thickness: number, rate: number): number {
  const C = m.density * m.specificHeat;
  return (C * thickness) / (4 * rate) + (C * (thickness / 2) ** 2) / m.thermalConductivity;
}

/** Motion steps over which a rig's heating time is spread, at least. */
const HEAT_STEPS = 300;
const BATH_STEPS = 20 * HEAT_STEPS;

export interface FurnaceOptions {
  materialId: number;
  /** Cube edge, voxels. */
  size?: number;
  h?: number;
  /** Furnace temperature, C. */
  furnaceT?: number;
  /** Stop after this many simulated seconds. */
  maxTime?: number;
}

/** A cube on the furnace hearth, heated by the furnace air through its
 *  faces. The furnace warms up over HEAT_STEPS steps (at most the cube's
 *  own heating time). The reading is the
 *  temperature at the cube's centre. Bonds weaken as they near the
 *  melting point and break at it; melted nodes stay where they are (loose
 *  nodes fall slowly, see PLAN.md open question 1), so the rig view draws
 *  them as a puddle. No latent heat: the temperature does not pause at
 *  the melting point. */
export function furnaceTest(o: FurnaceOptions): Experiment {
  const n = o.size ?? 6;
  const h = o.h ?? 0.005;
  const m = materialById(o.materialId);
  const lattice = buildLattice(boxGrid(n, n, n, o.materialId), h);
  const params = defaultParams();
  const target = o.furnaceT ?? 1000;
  const room = tuning.roomTemp;
  params.floorY = -0.5;
  params.voxel = h;
  params.envRate = tuning.furnaceRate;
  params.heatDt = Math.min(stableHeatDt(lattice, params.envRate), heatingTime(m, n * h, params.envRate) / HEAT_STEPS);
  const maxTime = o.maxTime ?? 3600;
  const centre = centreNodes(lattice, n);
  let step = 0, time = 0;
  const exp: Experiment = {
    kind: "furnace",
    lattice,
    specimen: { area: n * n * h * h, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      params.envT = room + (target - room) * smoothRamp(++step, HEAT_STEPS);
      time += params.heatDt;
      if (time >= maxTime) exp.done = true;
      return params;
    },
    read() {
      let t = 0;
      for (const i of centre) t += lattice.state[i * STATE_STRIDE + 9]!;
      t /= centre.length;
      if (step >= HEAT_STEPS && (Math.abs(target - t) < 1 || meltedFraction(lattice) === 1)) exp.done = true;
      return { strain: time, stress: t };
    },
  };
  return exp;
}

/** The node or nodes nearest the middle of an n-cube. */
function centreNodes(lattice: Lattice, n: number): number[] {
  const lo = Math.floor((n - 1) / 2), hi = Math.ceil((n - 1) / 2);
  const out: number[] = [];
  for (let i = 0; i < lattice.n; i++) {
    const x = lattice.cell[i * 3]!, y = lattice.cell[i * 3 + 1]!, z = lattice.cell[i * 3 + 2]!;
    if (x >= lo && x <= hi && y >= lo && y <= hi && z >= lo && z <= hi) out.push(i);
  }
  return out;
}

export interface ExpansionOptions {
  materialId: number;
  /** Bar length along x, voxels. */
  length?: number;
  /** Square cross-section, voxels. */
  width?: number;
  h?: number;
  /** Hot water bath temperature, C. */
  bathT?: number;
}

/** A bar along x lying in a water bath that warms up from room
 *  temperature. The gauge reads how much longer it is, end to end. No
 *  gravity and no clamp (the bar lies on rollers): a clamped end stops the
 *  bar growing sideways there, which cracked concrete. The bath warms over
 *  BATH_STEPS heat steps, 20 times the bar's heating time, so the bar's
 *  inside keeps up with its skin (a fast bath cracked concrete too). */
export function expansionTest(o: ExpansionOptions): Experiment {
  const nx = o.length ?? 40;
  const w = o.width ?? 3;
  const h = o.h ?? 0.005;
  const m = materialById(o.materialId);
  const lattice = buildLattice(boxGrid(nx, w, w, o.materialId), h);
  const params = defaultParams();
  const target = o.bathT ?? 100;
  const room = tuning.roomTemp;
  params.gravity = [0, 0, 0];
  params.voxel = h;
  params.envRate = tuning.bathRate;
  params.heatDt = Math.min(stableHeatDt(lattice, params.envRate), heatingTime(m, w * h, params.envRate) / HEAT_STEPS);
  const start: number[] = [], end: number[] = [];
  for (let i = 0; i < lattice.n; i++) {
    if (lattice.cell[i * 3] === 0) start.push(i);
    if (lattice.cell[i * 3] === nx - 1) end.push(i);
  }
  const meanX = (nodes: number[]) => nodes.reduce((s, i) => s + lattice.state[i * STATE_STRIDE]!, 0) / nodes.length;
  const L0 = nx - 1; // voxels between the end rows' centres
  let step = 0;
  const exp: Experiment = {
    kind: "expansion",
    lattice,
    specimen: { area: w * w * h * h, volume: lattice.n * h ** 3, length: L0 * h },
    done: false,
    next() {
      params.envT = room + (target - room) * smoothRamp(++step, BATH_STEPS);
      return params;
    },
    read() {
      const grow = meanX(end) - meanX(start) - L0;
      const rise = meanTemperature(lattice) - room;
      if (step >= BATH_STEPS && Math.abs(target - room - rise) < 0.1) exp.done = true;
      return { strain: rise, stress: grow * h * 1000 };
    },
  };
  return exp;
}

export interface HotplateOptions {
  materialId: number;
  /** Bar height along y, voxels. */
  length?: number;
  width?: number;
  h?: number;
  /** Hot plate temperature, C. The top end is held at room temperature
   *  by a water-cooled cap. */
  plateT?: number;
  /** Stop after this many simulated seconds even if not steady. */
  maxTime?: number;
}

/** A lagged bar (no heat lost through its sides) standing on a hot plate,
 *  with a water-cooled cap on top. Heat tag 1: the bottom row, held at the
 *  plate's temperature (eased in over tuning.rampSteps). Heat tag 2: the
 *  top row, held at room temperature. Thermometers along the bar; the
 *  graph follows the one three quarters of the way up. It stops when as
 *  much heat leaves through the cap as comes in from the plate (steady),
 *  and the measured conductivity is then heat flow times length over area
 *  times the temperature difference. No gravity: motion plays no part. */
export function hotplateTest(o: HotplateOptions): Experiment {
  const ny = o.length ?? 20;
  const w = o.width ?? 3;
  const h = o.h ?? 0.005;
  const lattice = buildLattice(boxGrid(w, ny, w, o.materialId), h);
  for (let i = 0; i < lattice.n; i++) {
    const y = lattice.cell[i * 3 + 1];
    lattice.nodeU[i * 4 + 3] = y === 0 ? 1 : y === ny - 1 ? 2 : 0;
  }
  const params = defaultParams();
  const target = o.plateT ?? 100;
  const room = tuning.roomTemp;
  params.gravity = [0, 0, 0];
  params.voxel = h;
  params.heatDt = stableHeatDt(lattice);
  const maxTime = o.maxTime ?? 48 * 3600;
  const probe = Math.round((3 * (ny - 1)) / 4);
  let step = 0, time = 0;
  const exp: Experiment = {
    kind: "hotplate",
    lattice,
    specimen: { area: w * w * h * h, volume: lattice.n * h ** 3, length: (ny - 1) * h },
    done: false,
    next() {
      params.tempA = room + (target - room) * smoothRamp(++step, tuning.rampSteps);
      time += params.heatDt;
      if (time >= maxTime) exp.done = true;
      return params;
    },
    read() {
      if (step >= tuning.rampSteps) {
        const qIn = heatFlow(lattice, 1), qOut = -heatFlow(lattice, 2);
        if (qIn > 0 && Math.abs(qIn - qOut) < 0.01 * qIn) exp.done = true;
      }
      return { strain: time, stress: layerTemperature(lattice, 1, probe) };
    },
  };
  return exp;
}

export interface MultimeterOptions {
  materialId: number;
  /** Bar size in voxels: length between the probes (x), then y and z. */
  size?: [number, number, number];
  h?: number;
}

/** Probe plates across the two end faces of a bar. One reading, no
 *  motion: the resistance of the bar's intact face bonds as a resistor
 *  network (electric.ts). */
export function multimeterTest(o: MultimeterOptions): Experiment {
  const [nx, ny, nz] = o.size ?? [40, 3, 3];
  const h = o.h ?? 0.005;
  const lattice = buildLattice(boxGrid(nx, ny, nz, o.materialId), h);
  const params = defaultParams();
  const exp: Experiment = {
    kind: "multimeter",
    lattice,
    specimen: { area: ny * nz * h * h, volume: lattice.n * h ** 3, length: nx * h },
    done: false,
    next() {
      exp.done = true;
      return params;
    },
    read() {
      return { strain: 0, stress: resistance(lattice, 0) };
    },
  };
  return exp;
}
