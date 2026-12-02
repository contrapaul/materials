import { boxGrid, buildLattice, type Lattice, type VoxelGrid } from "./lattice";
import { defaultParams, type StepParams } from "./params";
import tuning from "../../data/tuning.json";

// The two P0 rigs. Each owns a lattice and drives it one step at a time:
// next() returns the parameters for the coming step and moves the machine;
// read() turns the solver's out buffer into a point on the graph.

export interface Sample {
  /** Engineering strain, as a fraction. */
  strain: number;
  /** Engineering stress, MPa. Positive in tension for the tensile tester, positive in compression for the press. */
  stress: number;
}

export interface Experiment {
  kind: "tensile" | "press";
  lattice: Lattice;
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
  params.floorY = 0;
  const top = ny - 1;
  const speed = (o.strainRate ?? 0.05) * ny;
  const squash = o.squash ?? 0.4;
  let travel = -0.05 * ny; // start a little above the block
  let dir = 1;
  const area = nx * nz * h * h;
  const exp: Experiment = {
    kind: "press",
    lattice,
    done: false,
    next() {
      travel += dir * speed * params.dt;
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
  for (let i = 0; i < lattice.n; i++) top = Math.max(top, lattice.state[i * 8 + 1]);
  return top + 0.5;
}
