import { bondNoise, boxGrid, buildLattice, MAT_STRIDE, SLOT_COUNT, STATE_STRIDE, type Lattice, type VoxelGrid } from "./lattice";
import { defaultParams, type StepParams } from "./params";
import tuning from "../../data/tuning.json";
import type { BenchKind } from "../core/types";
import { materialById, materialByName, type Material } from "./materials";
import { resistance } from "./electric";
import { boxContainer, contentsVolume, fastestRate, stepContainer, type Container } from "./container";
import shape from "../../data/curves.json";
import { compressCurve, hardnessCurve, impactCurve, tensileCurve } from "./curves";
import { crumble, cutPlane } from "./cut";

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
 *  multimeter: one sample, strain 0, stress the resistance in ohms.
 *  testbed: strain is time in s, stress how far the footing has sunk in mm.
 *  drop: strain is the striker's travel in mm, stress its load in kN.
 *  projectile: strain is the ball's travel in mm, stress the sheet's load
 *  on it in kN.
 *  container: strain is time in days, stress the wall eaten in grams. */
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
  testbed: { x: "s", y: "mm" },
  drop: { x: "mm", y: "kN" },
  projectile: { x: "mm", y: "kN" },
  container: { x: "days", y: "g" },
  layup: { x: "strain", y: "MPa" },
  smart: { x: "s", y: "V" },
  bend: { x: "mm", y: "N" },
  mechanism: { x: "mm", y: "mm" },
  bridge: { x: "mm", y: "mm" },
  helmet: { x: "mm", y: "g-force" },
  vehicle: { x: "mm", y: "g-force" },
  furniture: { x: "mm", y: "kg" },
};

import type { Island } from "./islands";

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
  /** No solver: the rig moves its own state in next() (one call per
   *  frame), and the lattice is only there to be drawn. The container. */
  solverless?: boolean;
  /** Graph axes when they depend on an option (the smart bench); unset:
   *  SAMPLE_UNITS[kind]. */
  units?: { x: string; y: string };
  /** P11: when the bench hands broken-off pieces to debris (src/debris/).
   *  "split": every piece, held ones too, as soon as the specimen has
   *  come apart (supports let go, as a real anvil does). "free": pieces
   *  holding no driven node,
   *  as soon as they come loose (the plug a projectile punches out).
   *  Unset: never. */
  release?: "split" | "free";
  /** P11: the speed a released piece is thrown with, m/s in the lattice's
   *  axes. Pieces in the lattice only creep (everything is pushed slowly,
   *  see impactTest), so the rig says what a real test would do. Unset, or
   *  null for a piece: the piece keeps its own (rescaled) motion. */
  throw?(island: Island): [number, number, number] | null;
  /** P11: the bench has handed these nodes to debris; the rig ignores
   *  them from now on (loose shards under the ball are not the sheet). */
  detach?(nodes: readonly number[]): void;
  /** P11: read() changed lattice.nodeU (heat tags); the GPU solver must
   *  upload it again. The bench clears it after the upload. */
  nodeUChanged?: boolean;
  /** read() changed lattice.nodeF (the bridge cart's weight); the GPU
   *  solver must upload it again. The bench clears it after the upload. */
  nodeFChanged?: boolean;
  /** Below this strain the bench steps in small batches, so the elastic
   *  part of the curve gets enough readings. Unset: never. */
  fineStrain?: number;
  /** The furthest strain the run goes to, for the tensile rig's headroom.
   *  Unset: 0.5. */
  maxStrain?: number;
  /** Bonds read() has cut (src/sim/cut.ts) in lattice.nbr, as slots
   *  (node * SLOT_COUNT + slot). The GPU solver must cut the same ones in
   *  its copy; the bench empties the list once it has. */
  cuts?: number[];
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

/** Readings along a curve. Each call takes the rig's x now and gives the
 *  next of the curve's knots (corners and breaks, curves.ts) passed since
 *  the last call, or x itself, so no corner falls between two readings and
 *  the readings never go back. */
export function curveReader(knots: readonly number[]): (x: number) => number {
  let i = 0, last = -Infinity;
  return (x) => {
    while (i < knots.length && knots[i]! <= last) i++;
    const v = i < knots.length && knots[i]! < x ? knots[i++]! : x;
    last = Math.max(last, v);
    return v;
  };
}

/** A square bar standing on the y axis. The bottom grip holds still, the top
 *  grip (the crosshead) pulls up. The reading is the material's tensile
 *  curve (curves.ts) at the crosshead's strain; the lattice only shows the
 *  bar stretching, and is cut in two where the curve breaks (at the neck,
 *  or for a brittle bar at a repeatable row in the gauge). The crosshead
 *  speed is set so every material breaks after the same simulated time. */
export function tensileTest(o: TensileOptions): Experiment {
  const grip = o.grip ?? 3;
  const h = o.h ?? 0.001;
  const sh = o.shoulder ?? 0;
  const m = materialById(o.materialId);
  const curve = tensileCurve(m);
  const grid = dogBoneGrid(o.width, o.length, grip, sh, o.materialId);
  const ny = grid.ny;
  const lattice = buildLattice(grid, h, (_x, y) => (y < grip ? 1 : y >= ny - grip ? 2 : 0), shape.breakScale);
  const length = o.length;
  const speed = (o.strainRate ?? curve.breakStrain / shape.tensileSeconds) * length;
  const rampSteps = o.rampSteps ?? tuning.rampSteps;
  const stop = o.maxStrain ?? Infinity;
  const read = curveReader(curve.knots);
  const params = defaultParams();
  let step = 0, disp = 0, beyond = 0, broken = false;
  const g0 = grip + sh, g1 = ny - grip - sh - 1; // first and last gauge rows

  /** The row the bar parts above: the narrowest gauge row (the neck),
   *  nearest the middle on a tie; for a brittle bar, a repeatable row. */
  const breakRow = () => {
    if (m.elongation === 0) return g0 + Math.floor(bondNoise(o.materialId, length) * (g1 - g0));
    const lo = new Float64Array(2 * ny).fill(Infinity), hi = new Float64Array(2 * ny).fill(-Infinity);
    for (let i = 0; i < lattice.n; i++) {
      const y = lattice.cell[i * 3 + 1]!;
      for (const a of [0, 1]) {
        const v = lattice.state[i * STATE_STRIDE + a * 2]!;
        lo[2 * y + a] = Math.min(lo[2 * y + a]!, v);
        hi[2 * y + a] = Math.max(hi[2 * y + a]!, v);
      }
    }
    const mid = (g0 + g1) / 2;
    let best = g0, bestW = Infinity;
    for (let y = g0; y < g1; y++) {
      const w = hi[2 * y]! - lo[2 * y]! + hi[2 * y + 1]! - lo[2 * y + 1]!;
      if (w < bestW - 1e-4 || (Math.abs(w - bestW) <= 1e-4 && Math.abs(y - mid) < Math.abs(best - mid))) { best = y; bestW = w; }
    }
    return best;
  };

  const exp: Experiment = {
    kind: "tensile",
    lattice,
    specimen: { area: o.width * o.width * h * h, volume: lattice.n * h ** 3 },
    fineStrain: m.elongation > 0 ? (2 * m.yield) / (m.E * 1e3) : 0,
    maxStrain: Math.min(stop, curve.breakStrain + shape.afterBreakVoxels / length),
    cuts: [],
    done: false,
    next() {
      // Ease in: starting at full speed sends a jolt down the bar. Once it
      // has broken, the crosshead pulls the halves apart quickly.
      const v = broken ? shape.afterBreakSpeed : speed * smoothRamp(++step, rampSteps);
      params.group2Vel = [0, v, 0];
      disp += v * params.dt;
      if (broken && (beyond += v * params.dt) >= shape.afterBreakVoxels) exp.done = true;
      if (disp / length >= stop) exp.done = true;
      return params;
    },
    read() {
      // The extensometer stops at the break: the graph ends there.
      if (broken) return { strain: curve.breakStrain, stress: 0 };
      const e = read(disp / length);
      const stress = curve.stress(e);
      if (e >= curve.breakStrain) {
        broken = true;
        exp.cuts!.push(...cutPlane(lattice, 1, breakRow()));
      }
      return { strain: e, stress };
    },
  };
  return exp;
}

/** A plain bar pulled by the lattice alone: the reading is the force the
 *  voxels carry, not a material curve. The tensile bench reads the curve
 *  (PLAN.md 3.6); this is what the lattice calibration tests measure. */
export function latticePullTest(o: { materialId: number; width: number; length: number; grip?: number; h?: number; strainRate?: number; maxStrain?: number }): Experiment {
  const grip = o.grip ?? 3;
  const grid = boxGrid(o.width, o.length + 2 * grip, o.width, o.materialId);
  const h = o.h ?? 0.001;
  return pullTest("tensile", grid, o.length, o.width * o.width * h * h, { ...o, grip, h });
}

/** The tensile machine on any grid standing on the y axis: rows below
 *  grip are held, rows at the top above grip pull up. Strain is over
 *  length (the gauge), stress over area (m2). */
function pullTest(
  kind: BenchKind, grid: VoxelGrid, length: number, area: number,
  o: { grip?: number; h?: number; strainRate?: number; maxStrain?: number; rampSteps?: number },
): Experiment {
  const grip = o.grip ?? 3;
  const h = o.h ?? 0.001;
  const ny = grid.ny;
  const lattice = buildLattice(grid, h, (_x, y) =>
    y < grip ? 1 : y >= ny - grip ? 2 : 0,
  );
  const rate = o.strainRate ?? 0.02;
  const maxStrain = o.maxStrain ?? 0.5;
  const params = defaultParams();
  const speed = rate * length;
  const rampSteps = o.rampSteps ?? tuning.rampSteps;
  let stepCount = 0;
  let disp = 0;
  const exp: Experiment = {
    kind,
    lattice,
    specimen: { area, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      // Ease in: starting at full speed sends a jolt down the bar that
      // yields the rows next to the moving grip before the rest is loaded.
      const v = speed * smoothRamp(++stepCount, rampSteps);
      params.group2Vel = [0, v, 0];
      disp += v * params.dt;
      if (disp / length >= maxStrain) exp.done = true;
      return params;
    },
    read(out) {
      let fy = 0;
      const { nodeU, n } = lattice;
      for (let i = 0; i < n; i++) if (nodeU[i * 4 + 1] === 2) fy += out[i * 4 + 1];
      return { strain: disp / length, stress: -fy / area / 1e6 };
    },
  };
  return exp;
}

/** Fibre directions in a lay-up, as the angle from the pull (y) axis of
 *  each ply in turn through the thickness (z), repeating. */
export const LAYUPS = {
  "0": [0],
  "90": [90],
  "0/90": [0, 90],
} as const;
export type Layup = keyof typeof LAYUPS;

export interface LayupOptions {
  /** Fibre material id, or 0 for plain epoxy. */
  fibreId: number;
  layup: Layup;
  /** Coupon width (x) and gauge length (y) in voxels, and plies (z). */
  width?: number;
  length?: number;
  plies?: number;
  h?: number;
  strainRate?: number;
  maxStrain?: number;
}

/** A flat coupon of epoxy with fibres laid in it. In each ply every other
 *  line of voxels is fibre, along y (0) or along x (90). Plies stack
 *  along z. No +45/-45: tried 2026-12-03, it came out no stronger than
 *  90, because the lattice's diagonal fibres scissor and leave the epoxy
 *  pulled in tension; a real one is 2 to 3 times stronger (the epoxy
 *  carries it in shear). */
export function layupGrid(o: LayupOptions & { grip: number }): VoxelGrid {
  const nx = o.width ?? 8, nz = o.plies ?? 4;
  const ny = (o.length ?? 24) + 2 * o.grip;
  const matrix = materialByName("epoxy").id;
  const angles = LAYUPS[o.layup];
  const cells = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z++) {
    const a = angles[z % angles.length]!;
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const fibre = a === 0 ? x % 2 === 0 : y % 2 === 0;
        cells[x + nx * (y + ny * z)] = fibre && o.fibreId ? o.fibreId : matrix;
      }
  }
  return { nx, ny, nz, cells };
}

/** The tensile machine pulling a lay-up coupon along y. */
export function layupTest(o: LayupOptions): Experiment {
  const grip = 3, h = o.h ?? 0.001;
  const grid = layupGrid({ ...o, grip });
  const exp = pullTest("layup", grid, o.length ?? 24, grid.nx * grid.nz * h * h, { grip, h, strainRate: o.strainRate, maxStrain: o.maxStrain ?? 0.05 });
  // The coupon snaps: read often enough that the peak is not missed.
  exp.maxBatch = 25;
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

/** A block on the anvil, squashed by a platen coming down, then released.
 *  The reading is the material's compression curve (curves.ts) at the
 *  platen's squash; the lattice only shows the block squashing. A brittle
 *  block is crumbled (cut.ts) when its curve crushes, and the platen goes
 *  on into the rubble. The platen slows on contact with a brittle block
 *  so it crushes after the same simulated time whatever the material. */
export function pressTest(o: PressOptions): Experiment {
  const h = o.h ?? 0.002;
  const [nx, ny, nz] = o.size;
  const m = materialById(o.materialId);
  const curve = compressCurve(m);
  const lattice = buildLattice(boxGrid(nx, ny, nz, o.materialId), h, undefined, shape.breakScale);
  const params = defaultParams();
  params.floorY = -0.5; // the bottom cubes just touch the anvil
  const top = ny - 1;
  const E = m.E * 1e3;
  const approach = (o.strainRate ?? 0.05) * ny;
  const crush = curve.crushStrain;
  const crushEnd = crush === null ? null : curve.knots[1]!;
  // Slow from contact to the crush, or to twice the yield strain, so the
  // elastic part gets enough readings; then the usual rate.
  const ec = m.compressive / E;
  const slowUntil = crush ?? 2 * ec;
  const slow = (o.strainRate ?? ec / shape.pressSeconds) * ny;
  const squash = o.squash ?? (crushEnd === null ? 0.4 : crushEnd + shape.brittleSquash);
  const read = curveReader(curve.knots);
  let travel = -0.05 * ny; // start a little above the block
  let dir = 1;
  let step = 0;
  let crumbled = false, crushed = false, furthest = 0, furthestStress = 0;
  const area = nx * nz * h * h;
  const exp: Experiment = {
    kind: "press",
    lattice,
    maxBatch: 25,
    specimen: { area, volume: lattice.n * h ** 3 },
    fineStrain: crush === null ? slowUntil : 0,
    cuts: [],
    done: false,
    next() {
      // Ease in, as the tensile crosshead does: arriving at full speed
      // gave a spike at zero strain.
      const v = dir < 0 || travel < 0 ? approach : crushed ? shape.afterBreakSpeed : travel / ny < slowUntil ? slow : approach;
      travel += dir * v * smoothRamp(++step, tuning.rampSteps) * params.dt;
      if (travel / ny >= squash) dir = -1;
      if (dir < 0 && travel < -0.1 * ny) exp.done = true;
      params.platenY = top + 0.5 - travel;
      return params;
    },
    read() {
      // Rubble carries nothing: the graph ends at the crush.
      if (crushed) return { strain: crushEnd!, stress: 0 };
      const x = Math.max(0, travel / ny);
      // Lifting off: the block springs back elastically from its furthest squash.
      if (dir < 0) return { strain: x, stress: Math.max(0, furthestStress - E * (furthest - x)) };
      const e = read(x);
      const stress = curve.stress(e);
      if (e > furthest) { furthest = e; furthestStress = stress; }
      if (crush !== null && e >= crush && !crumbled) {
        crumbled = true;
        exp.cuts!.push(...crumble(lattice, shape.crumbleSize));
      }
      if (crushEnd !== null && e >= crushEnd) crushed = true;
      return { strain: e, stress };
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
  /** Striker speed, voxels per simulated second. Unset: the bar breaks
   *  after the same simulated time whatever the material. */
  speed?: number;
  /** Stop when the striker has travelled this far, voxels. Unset: once the
   *  bar has broken and its halves have parted. */
  maxTravel?: number;
}

/** A notched bar on two supports, struck at mid-span on the face opposite
 *  the notch (Charpy layout). The striker is driven down at a steady speed
 *  instead of swinging: the solver's mass scaling makes a real swing far
 *  too slow, and the energy absorbed is the area under load against travel
 *  either way. Group 1: the two support lines. Group 2: the striker face.
 *  The reading is the material's impact curve (curves.ts), whose area is
 *  its Charpy energy; the lattice only shows the bar bending, and is cut
 *  through the notch where the curve has fallen to nothing. */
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
    shape.breakScale,
  );
  const curve = impactCurve(materialById(o.materialId), { span: span * h, width: nz * h, ligament: (ny - notch) * h });
  const params = defaultParams();
  const speed = o.speed ?? Math.max(1e-6, curve.end / h / shape.impactSeconds);
  const read = curveReader(curve.knots);
  let step = 0, travel = 0, beyond = 0, broken = false;
  const exp: Experiment = {
    kind: "impact",
    lattice,
    release: "split",
    // The halves fly on, away from the striker and outward from the notch.
    throw(isl) {
      const out = Math.sign(isl.centre[0] - (c0 + c1) / 2);
      return [out * tuning.impactThrow, -tuning.impactThrow, 0];
    },
    maxBatch: 25,
    specimen: { area: (ny - notch) * nz * h * h, volume: lattice.n * h ** 3 },
    cuts: [],
    done: false,
    next() {
      const v = broken ? shape.afterBreakSpeed : speed * smoothRamp(++step, tuning.rampSteps);
      params.group2Vel = [0, -v, 0];
      travel += v * params.dt;
      if (broken && (beyond += v * params.dt) >= shape.afterBreakVoxels) exp.done = true;
      if (o.maxTravel !== undefined && travel >= o.maxTravel) exp.done = true;
      return params;
    },
    read() {
      // The graph ends where the load has fallen to nothing.
      if (broken) return { strain: curve.end * 1000, stress: 0 };
      const x = read(travel * h);
      if (x >= curve.end) {
        broken = true;
        exp.cuts!.push(...cutPlane(lattice, 0, c0)); // through the notch
      }
      return { strain: x * 1000, stress: curve.load(x) / 1000 };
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
 *  The reading is the material's hardness curve (curves.ts): the mean
 *  pressure under the indenter, levelling off at its Vickers hardness. The
 *  lattice only shows the dent. */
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
  const curve = hardnessCurve(materialById(o.materialId), maxDepth * h);
  const read = curveReader(curve.knots);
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
    read() {
      const d = read(depth * h);
      return { strain: d * 1000, stress: curve.pressure(d) };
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
   *  by a water-cooled cap. A plate at or above the bar's melting point
   *  melts it, and the run ends there (P11). */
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
  /** The lowest layer not yet melted: the one on the plate. */
  let onPlate = 0;
  const layerMelted = (y: number, melt: number) => {
    for (let i = 0; i < lattice.n; i++)
      if (lattice.cell[i * 3 + 1] === y && lattice.state[i * STATE_STRIDE + 9]! < melt) return false;
    return true;
  };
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
      // P11: a bar on a plate past its melting point melts down. A melted
      // bond carries no heat, so once the bottom layer has melted the bar
      // sinks into the puddle and the next layer sits on the plate (it
      // takes the plate's heat tag). It ends when the layer under the
      // water-cooled cap has gone, and gives no conductivity.
      if (meltedFraction(lattice) > 0) {
        const melt = lattice.mats[o.materialId * MAT_STRIDE + 9]!;
        while (onPlate < ny - 1 && layerMelted(onPlate, melt)) onPlate++;
        if (onPlate >= ny - 1) exp.done = true;
        else {
          let changed = false;
          for (let i = 0; i < lattice.n; i++)
            if (lattice.cell[i * 3 + 1] === onPlate && lattice.nodeU[i * 4 + 3] !== 1) { lattice.nodeU[i * 4 + 3] = 1; changed = true; }
          if (changed) exp.nodeUChanged = true;
        }
      } else if (step >= tuning.rampSteps) {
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

// P5: scale models.

/** What a test bed's ground is made of. slab and raft are a LAYER-voxel
 *  concrete or oak layer laid on sand. */
export type Foundation = "sand" | "clay" | "slab" | "raft" | "bedrock";
export const FOUNDATIONS: Foundation[] = ["sand", "clay", "slab", "raft", "bedrock"];
const LAYER = 2;

export interface TestbedOptions {
  foundation: Foundation;
  /** Bed width (x and z) and depth, voxels. */
  bed?: [number, number];
  /** Footing edge, voxels. */
  block?: number;
  h?: number;
  /** The building's pressure on the ground under its footing, kPa. */
  pressure?: number;
  /** Footing speed while it sinks, voxels per simulated second. At 0.5
   *  the push on stiff ground was mostly the bonds' damping, not their
   *  stretch (bedrock read 700 kPa under a 50 kPa building). */
  speed?: number;
}

/** What a test bed reports besides its samples. */
export interface TestbedState {
  /** The building's pressure, kPa. */
  pressure: number;
  /** "held" once the ground, with the footing at rest, pushes back with
   *  the building's pressure; "sank" when the footing went half its own
   *  height down without that; "loading" until either. */
  result: "loading" | "held" | "sank";
  /** How far the footing had gone down when the ground held it, mm.
   *  Unset until held. */
  settlement?: number;
  /** Sank after pushing back with the building's pressure for a while (a
   *  slab cracked). */
  gaveWay?: boolean;
  /** The ground's push on the footing at the last reading, kPa. While the
   *  footing moves this is mostly the bonds' damping on stiff ground, so
   *  it is for checks, not for the panel. */
  push?: number;
}
export type TestbedExperiment = Experiment & { testbed: TestbedState };

/** A model building's footing, a steel cube (group 2; steel so it never
 *  crushes and only the ground decides), on a bed of ground in a rigid
 *  box (bottom and side walls held: group 1), bonded to the ground. The
 *  walls hold only the ground under the top LAYER rows, so a slab or raft
 *  lies on the sand instead of spanning between the walls. A
 *  footing under a set weight sinks until the ground pushes back as hard;
 *  letting the weight do it is far too slow in this solver (the steel's
 *  mass scaling makes it creep), so the footing is pushed down slowly and
 *  eases to a stop when the ground pushes back with the building's
 *  pressure. Part of that push is only the bonds' damping, so the rig
 *  waits for it to settle: still the building's pressure means held, less
 *  means the footing goes on down and stops at a harder push next time. A
 *  footing half its height down without being held sank. The
 *  graph is settlement against time. The ground has no weight of its
 *  own: this sand does not get stronger with depth, so its own weight
 *  would only squash it. */
export function testbedTest(o: TestbedOptions): Experiment {
  const [B, D] = o.bed ?? [16, 8];
  const S = o.block ?? 4;
  const h = o.h ?? 0.01;
  const target = o.pressure ?? 200;
  const id = (n: string) => materialByName(n).id;
  const ground = o.foundation === "bedrock" ? id("granite") : o.foundation === "clay" ? id("soft clay") : id("sand");
  const top = o.foundation === "slab" ? id("concrete") : o.foundation === "raft" ? id("oak") : ground;
  const nx = B, ny = D + S, nz = B;
  const x0 = Math.floor((B - S) / 2);
  const cells = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const inBlock = y >= D && x >= x0 && x < x0 + S && z >= x0 && z < x0 + S;
        cells[x + nx * (y + ny * z)] = y < D - LAYER ? ground : y < D ? top : inBlock ? id("mild steel") : 0;
      }
  const lattice = buildLattice({ nx, ny, nz, cells }, h, (x, y, z) =>
    y >= D ? 2 : y === 0 || (y < D - LAYER && (x === 0 || z === 0 || x === nx - 1 || z === nz - 1)) ? 1 : 0,
  );
  const params = defaultParams();
  params.gravity = [0, 0, 0];
  const area = (S * h) ** 2;
  const speed = o.speed ?? 0.1;
  const state: TestbedState = { pressure: target, result: "loading" };
  const rest = tuning.testbedRest;
  let step = 0, travel = 0, v = 0, pushing = 0;
  // resting: steps since the footing was told to stop, or -1 while it goes
  // down. aim: the push to stop at, kPa. low, high: the push's range over
  // the last rest.window steps.
  let resting = -1, aim = target, low = Infinity, high = -Infinity, windowEnd = 0, reached = false;
  const exp: Experiment = {
    kind: "testbed",
    lattice,
    maxBatch: 25,
    specimen: { area, volume: S ** 3 * h ** 3 },
    done: false,
    next() {
      // Eased in from rest, and eased to a stop once held: a sudden change
      // of speed jolts the lattice and cracks it.
      ++step;
      if (resting < 0) v = Math.min(speed * smoothRamp(++pushing, tuning.rampSteps), v + speed * 0.01);
      else { v *= 0.97; resting++; }
      params.group2Vel = [0, -v, 0];
      travel += v * params.dt;
      return params;
    },
    read(out) {
      let fy = 0;
      for (let i = 0; i < lattice.n; i++) if (lattice.nodeU[i * 4 + 1] === 2) fy += out[i * 4 + 1]!;
      const kPa = fy / area / 1000;
      state.push = kPa;
      if (resting < 0) {
        if (kPa >= aim) {
          reached = true;
          resting = 0; windowEnd = rest.window; low = Infinity; high = -Infinity;
        }
      } else {
        low = Math.min(low, kPa); high = Math.max(high, kPa);
        if (resting >= windowEnd) {
          if (high - low <= rest.steady * target || resting >= rest.most) {
            if (kPa >= target) {
              state.result = "held";
              state.settlement = travel * h * 1000;
              exp.done = true;
            } else {
              aim *= Math.min(rest.stepUp, (rest.over * target) / Math.max(kPa, 1e-9));
              resting = -1; pushing = 0;
            }
          }
          windowEnd = resting + rest.window; low = Infinity; high = -Infinity;
        }
      }
      if (state.result === "loading" && travel >= S / 2) { state.result = "sank"; state.gaveWay = reached; exp.done = true; }
      return { strain: step * params.dt, stress: travel * h * 1000 };
    },
  };
  (exp as TestbedExperiment).testbed = state;
  return exp;
}

export interface DropOptions {
  materialId: number;
  /** Plate size in voxels: length (x, between the supports' outer
   *  edges), thickness (y), width (z). */
  size?: [number, number, number];
  h?: number;
  /** Falling weight, kg, and drop height, m. */
  mass?: number;
  height?: number;
  /** Striker speed while it pushes in, voxels per simulated second. */
  speed?: number;
}

/** Drop tower: a weight falls on the middle of a plate lying on two
 *  supports. A real fall is far too fast for the solver (mass scaling,
 *  see impactTest), so the striker pushes in slowly and the rig keeps
 *  count of energy instead: the weight arrives with m g H, and every bit
 *  of push (load times travel) takes energy away from it, while the
 *  extra drop as it pushes in gives some back. The weight stops when its
 *  energy is used up (the plate held, with a dent), or the load falls
 *  away after the peak (the plate broke). Group 1: the support lines.
 *  Group 2: a 2 by 2 striker face. */
export function dropTest(o: DropOptions): Experiment {
  const [nx, ny, nz] = o.size ?? [20, 2, 8];
  const h = o.h ?? 0.0025;
  const M = o.mass ?? 1;
  const H = o.height ?? 0.5;
  const g = tuning.gravity;
  const c0 = Math.floor(nx / 2) - 1, z0 = Math.floor(nz / 2) - 1;
  const lattice = buildLattice(boxGrid(nx, ny, nz, o.materialId), h, (x, y, z) =>
    y === 0 && (x === 1 || x === nx - 2) ? 1 : y === ny - 1 && (x === c0 || x === c0 + 1) && (z === z0 || z === z0 + 1) ? 2 : 0,
  );
  const params = defaultParams();
  const speed = o.speed ?? 1;
  let step = 0, travel = 0, work = 0, lastTravel = 0, peak = 0, peakTravel = 0, moving = true, v = 0, still = 0;
  const exp: Experiment = {
    kind: "drop",
    lattice,
    maxBatch: 25,
    specimen: { area: nz * ny * h * h, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      // Stopped: ease to rest (a sudden stop jolts the lattice), then let
      // the plate spring back for 1000 steps.
      v = moving ? speed * smoothRamp(++step, tuning.rampSteps) : v * 0.97;
      params.group2Vel = [0, -v, 0];
      travel += v * params.dt;
      if (!moving && ++still > 1000) exp.done = true;
      return params;
    },
    read(out) {
      let fy = 0;
      for (let i = 0; i < lattice.n; i++) if (lattice.nodeU[i * 4 + 1] === 2) fy += out[i * 4 + 1]!;
      const dx = (travel - lastTravel) * h; // m since the last reading
      lastTravel = travel;
      work += fy * dx;
      const kN = fy / 1000;
      if (kN > peak) { peak = kN; peakTravel = travel; }
      const left = M * g * (H + travel * h) - work;
      if (moving && left <= 0) { moving = false; dropState.result = "held"; }
      if (moving && peak > 0 && kN < 0.02 * peak && travel > peakTravel + 1) {
        moving = false; exp.done = true; dropState.result = "broke";
      }
      dropState.energyLeft = Math.max(0, left);
      return { strain: travel * h * 1000, stress: kN };
    },
  };
  const dropState: DropState = { energy: M * g * H, energyLeft: M * g * H, result: "falling" };
  (exp as DropExperiment).drop = dropState;
  return exp;
}

/** What a drop test reports besides its samples. */
export interface DropState {
  /** Energy the weight arrives with, J. */
  energy: number;
  /** Energy it still has, J (0 once stopped). */
  energyLeft: number;
  result: "falling" | "held" | "broke";
}
export type DropExperiment = Experiment & { drop: DropState };

export interface ProjectileOptions {
  materialId: number;
  /** Sheet side in voxels (square, x and z); its edges are clamped. */
  size?: number;
  /** Sheet thickness in voxels (y). */
  thickness?: number;
  /** Voxel size, m. */
  h?: number;
  /** Ball radius in voxels, mass in kg, arrival speed in m/s. */
  radius: number;
  mass: number;
  speed: number;
  /** How fast the ball is pushed in, voxels per simulated second (see below). */
  push?: number;
}

/** What a projectile run reports besides its samples. */
export interface ProjectileState {
  /** Energy the ball arrives with, J, and what it still has. */
  energy: number;
  energyLeft: number;
  result: "flying" | "held" | "through";
  /** How far the ball's tip went below the sheet's top face, mm (the
   *  sheet bulges, so it can be more than the thickness). */
  dent: number;
  /** Speed the ball leaves with, m/s (0 unless it went through). */
  exitSpeed: number;
  /** The ball now, lattice units: [x, y, z, radius] (for the rig view). */
  ball: [number, number, number, number];
}
export type ProjectileExperiment = Experiment & { projectile: ProjectileState };

/** P11. A ball fired at a square sheet clamped on all four edges (group
 *  1). A real shot is far too fast for the solver (mass scaling, see
 *  impactTest), so as on the drop tower the ball is pushed in slowly and
 *  the rig keeps count of energy: the ball arrives with 1/2 m v2, and every
 *  bit of push (the sheet's load on it times travel) takes energy away. It
 *  stops when the energy is used up (held, with a dent) or once it is
 *  wholly below the sheet (through), leaving at the speed its energy left
 *  gives. The ball is a rigid sphere in the solver (StepParams.sphere),
 *  travelling down. Pieces it knocks loose (the plug) go to debris. */
export function projectileTest(o: ProjectileOptions): ProjectileExperiment {
  const n = o.size ?? 40;
  const ny = o.thickness ?? 2;
  const h = o.h ?? 0.001;
  const r = o.radius;
  const lattice = buildLattice(boxGrid(n, ny, n, o.materialId), h, (x, _y, z) =>
    x === 0 || z === 0 || x === n - 1 || z === n - 1 ? 1 : 0,
  );
  const params = defaultParams();
  const push = o.push ?? 1;
  const top = ny - 0.5;
  const c = (n - 1) / 2;
  const startY = top + r + 0.5; // half a voxel clear of the top face
  let step = 0, travel = 0, work = 0, lastTravel = 0, moving = true, v = 0, still = 0, peak = 0;
  const detached = new Uint8Array(lattice.n);
  const E0 = 0.5 * o.mass * o.speed * o.speed;
  const state: ProjectileState = { energy: E0, energyLeft: E0, result: "flying", dent: 0, exitSpeed: 0, ball: [c, startY, c, r] };
  const exp = {
    kind: "projectile",
    lattice,
    maxBatch: 25,
    release: "free",
    specimen: { area: n * n * h * h, volume: lattice.n * h ** 3 },
    done: false,
    next() {
      // Held: ease to rest (a sudden stop jolts the lattice), then let the
      // sheet spring back for 1000 steps.
      v = moving ? push * smoothRamp(++step, tuning.rampSteps) : v * 0.97;
      travel += v * params.dt;
      if (!moving && ++still > 1000) exp.done = true;
      state.ball = [c, startY - travel, c, r];
      params.sphere = state.ball;
      return params;
    },
    read(out: Float32Array) {
      let load = 0;
      for (let i = 0; i < lattice.n; i++) if (lattice.nodeU[i * 4 + 1] === 0 && !detached[i]) load += out[i * 4 + 2]!;
      peak = Math.max(peak, load);
      const dx = (travel - lastTravel) * h;
      lastTravel = travel;
      work += Math.max(0, load) * dx;
      const tipY = startY - travel - r;
      state.dent = Math.max(0, top - tipY) * h * 1000;
      if (moving) {
        const left = E0 - work;
        if (left <= 0) {
          moving = false;
          state.result = "held";
          state.energyLeft = 0;
        } else {
          state.energyLeft = left;
          // Through: wholly below where the sheet was, and the sheet no
          // longer holds it (a thin sheet can bulge far around the ball).
          if (startY - travel + r < -0.5 && load < 0.02 * peak) {
            moving = false;
            exp.done = true;
            state.result = "through";
            state.exitSpeed = Math.sqrt((2 * left) / o.mass);
          }
        }
      }
      return { strain: travel * h * 1000, stress: load / 1000 };
    },
    detach(nodes) { for (const i of nodes) detached[i] = 1; },
    // The plug (pieces under the ball) leaves with the ball; the rest keep
    // their own motion.
    throw(isl) {
      const dxz = Math.hypot(isl.centre[0] - c, isl.centre[2] - c);
      if (dxz > r) return null;
      return [0, -Math.sqrt((2 * state.energyLeft) / o.mass), 0];
    },
    projectile: state,
  } as ProjectileExperiment;
  return exp;
}

export interface ContainerOptions {
  materialId: number;
  /** An id in data/contents.json. */
  contents: string;
  /** Outer size in cells; walls are one cell thick. */
  size?: [number, number, number];
  h?: number;
  /** How full, 0 to 1 of the inside height. */
  fill?: number;
  /** Stop after this long if nothing leaks, s. */
  maxTime?: number;
  seed?: number;
}

export type ContainerExperiment = Experiment & { container: Container };

/** Frames over which the first hole is expected to appear. */
const CORRODE_FRAMES = 600;
/** Seconds per frame once the contents pour out. */
const POUR_DT = 1 / 60;

/** An open box of one wall material holding contents that may eat it
 *  (container.ts). Solverless: next() advances the container by one
 *  frame's worth of time, days per frame while the walls hold, sized so
 *  the first hole comes after about CORRODE_FRAMES frames, then real time
 *  while it leaks (back to days if a hole above the floor stops it).
 *  Lattice nodes are the wall cells; a cell that is eaten
 *  through gets damage 1 and state float 10 set to 1 (gone). Samples:
 *  time in days against wall eaten in grams. */
export function containerTest(o: ContainerOptions): Experiment {
  const c = boxContainer(o);
  const { nx, ny, nz } = c;
  const lattice = buildLattice({ nx, ny, nz, cells: c.cells.slice() }, c.h);
  const params = defaultParams();
  params.gravity = [0, 0, 0];
  const maxTime = o.maxTime ?? 5 * 365.25 * 24 * 3600;
  const r = fastestRate(c);
  const slow = Math.min(maxTime, r > 0 ? 1 / (1.3 * r) : maxTime) / CORRODE_FRAMES;
  let drained = 0;
  const exp: Experiment = {
    kind: "container",
    lattice,
    solverless: true,
    specimen: { area: (nx - 2) * (nz - 2) * c.h * c.h, volume: lattice.n * c.h ** 3 },
    done: false,
    next() {
      stepContainer(c, c.holes.length ? POUR_DT : slow);
      for (let i = 0; i < lattice.n; i++) {
        const k = lattice.cell[i * 3]! + nx * (lattice.cell[i * 3 + 1]! + ny * lattice.cell[i * 3 + 2]!);
        if (c.cells[k]) continue;
        lattice.state[i * STATE_STRIDE + 3] = 1;
        lattice.state[i * STATE_STRIDE + 10] = 1;
      }
      // Empty: done a second after the last drop. Still holding some (a
      // hole above the floor): the rest keeps eating the walls, and may
      // leak again, until maxTime.
      if (contentsVolume(c) <= 0 && ++drained > 60) exp.done = true;
      if (!c.holes.length && c.time >= maxTime) exp.done = true;
      return params;
    },
    read() {
      return { strain: c.time / 86400, stress: c.lost * 1000 };
    },
  };
  (exp as ContainerExperiment).container = c;
  return exp;
}
