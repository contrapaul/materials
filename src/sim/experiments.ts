import { boxGrid, buildLattice, STATE_STRIDE, type Lattice, type VoxelGrid } from "./lattice";
import { defaultParams, type StepParams } from "./params";
import tuning from "../../data/tuning.json";
import type { BenchKind } from "../core/types";
import { materialById } from "./materials";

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
 *  scale: strain is time in s, stress the force on the pan in N. */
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
};

export interface Experiment {
  kind: BenchKind;
  lattice: Lattice;
  /** Specimen size in SI units, for the readouts in results.ts. area (m2):
   *  what the stress is measured over: the gauge cross-section (tensile),
   *  the block's top (press), the bar behind the notch (impact), the
   *  indenter face (hardness), the cube's base (scale). volume (m3): the
   *  whole specimen. */
  specimen: { area: number; volume: number };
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
