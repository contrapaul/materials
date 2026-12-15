import tuning from "../../data/tuning.json";
import { bondRules, materialById } from "./materials";

// A block of voxels becomes a lattice: one node per voxel, joined to its 6
// face neighbours and 12 edge neighbours by springs ("bonds"). With equal
// spring stiffness k on both kinds, a cubic lattice is isotropic with
// Young's modulus E = 2.5 k / h and Poisson's ratio 0.25, so k = 0.4 E h.
//
// Units inside the solver: positions and velocities in lattice units (one
// voxel = 1), forces in newtons, time in seconds. The buffers here are laid
// out exactly as the WebGPU solver reads them, so both solvers share them.

export const SLOT_COUNT = 18;

/** Floats per node in Lattice.state: pos xyz + damage, vel xyz + plastic
 *  volume pressure, squeeze, temperature (C) + 2 spare. */
export const STATE_STRIDE = 12;

/** Neighbour offsets. Slot s and slot s ^ 1 point in opposite directions. */
export const SLOTS: [number, number, number][] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  [1, 1, 0], [-1, -1, 0], [1, -1, 0], [-1, 1, 0],
  [1, 0, 1], [-1, 0, -1], [1, 0, -1], [-1, 0, 1],
  [0, 1, 1], [0, -1, -1], [0, 1, -1], [0, -1, 1],
];

export const REST = SLOTS.map(([x, y, z]) => Math.hypot(x, y, z));

/** Floats per material in the material table: kL, y0, hard, breakT, yC,
 *  breakC, density, soften, expansion (per K), melt (C), conductivity
 *  (W/(m K)), heat capacity (J/(m3 K)). */
export const MAT_STRIDE = 12;
export const MAX_MATERIALS = 64;

export interface VoxelGrid {
  nx: number;
  ny: number;
  nz: number;
  /** Material id per cell, 0 for empty. Index x + nx * (y + ny * z). */
  cells: Uint8Array;
}

export interface Lattice {
  n: number;
  /** Voxel size in metres. */
  h: number;
  dt: number;
  /** Per node, STATE_STRIDE floats: pos xyz + damage, vel xyz + plastic
   *  volume pressure, then squeeze (the strain of the node's most compressed
   *  bond, positive, 0 when none is), temperature in C, and two spare. */
  state: Float32Array;
  /** Per node, per slot: neighbour index, or -1 for none or broken. */
  nbr: Int32Array;
  /** Per node, per slot: plastic strain of that bond. */
  plastic: Float32Array;
  /** Per node: material id, group (0 free, 1 and 2 driven), initial bond
   *  count, heat tag (0 free, 1 held at StepParams.tempA, 2 held at tempB). */
  nodeU: Uint32Array;
  /** Per node: 1 / (inertial mass * h), true mass / (inertial mass * h), spare, spare. */
  nodeF: Float32Array;
  /** Bond rules per material id, MAT_STRIDE floats each, k already in N per lattice unit. */
  mats: Float32Array;
  /** Per node, written each step. Driven nodes: internal force xyz. Free nodes: platen force, floor force, 0. w: how close to yield (1 = yielding). */
  out: Float32Array;
  /** Original grid coordinates per node (x, y, z). */
  cell: Int32Array;
}

export function buildLattice(
  grid: VoxelGrid,
  h: number,
  groupOf: (x: number, y: number, z: number) => number = () => 0,
  /** Multiplies every break strain (tension and crush). Rigs that read a
   *  curve raise it so the voxels break only when the curve says (cut.ts). */
  breakScale = 1,
): Lattice {
  const { nx, ny, nz, cells } = grid;
  const dt = tuning.dt;
  const index = new Int32Array(nx * ny * nz).fill(-1);
  let n = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i]) index[i] = n++;
  if (n > tuning.maxVoxels) throw new Error(`specimen has ${n} voxels; the budget is ${tuning.maxVoxels} (data/tuning.json maxVoxels)`);

  const mats = new Float32Array(MAX_MATERIALS * MAT_STRIDE);
  const kSI = new Float64Array(MAX_MATERIALS);
  for (let i = 0; i < cells.length; i++) {
    const id = cells[i];
    if (!id || kSI[id]) continue;
    if (id >= MAX_MATERIALS) throw new Error(`material id ${id} is over ${MAX_MATERIALS - 1}`);
    const r = bondRules(materialById(id));
    kSI[id] = r.kPerMetre * h;
    mats.set([kSI[id] * h, r.y0, r.hard, r.breakT * breakScale, r.yC, r.breakC * breakScale, r.density, r.soften,
      r.expansion, r.melt, r.conductivity, r.heatCapacity], id * MAT_STRIDE);
  }

  const state = new Float32Array(n * STATE_STRIDE);
  const nbr = new Int32Array(n * SLOT_COUNT).fill(-1);
  const plastic = new Float32Array(n * SLOT_COUNT);
  const nodeU = new Uint32Array(n * 4);
  const nodeF = new Float32Array(n * 4);
  const out = new Float32Array(n * 4);
  const cell = new Int32Array(n * 3);

  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const c = x + nx * (y + ny * z);
        const i = index[c];
        if (i < 0) continue;
        const id = cells[c];
        state[i * STATE_STRIDE] = x;
        state[i * STATE_STRIDE + 1] = y;
        state[i * STATE_STRIDE + 2] = z;
        state[i * STATE_STRIDE + 9] = tuning.roomTemp;
        cell.set([x, y, z], i * 3);
        let count = 0;
        let sumK = tuning.contactFactor * kSI[id];
        for (let s = 0; s < SLOT_COUNT; s++) {
          const [dx, dy, dz] = SLOTS[s];
          const X = x + dx, Y = y + dy, Z = z + dz;
          if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
          const j = index[X + nx * (Y + ny * Z)];
          if (j < 0) continue;
          nbr[i * SLOT_COUNT + s] = j;
          sumK += Math.min(kSI[id], kSI[cells[X + nx * (Y + ny * Z)]]);
          count++;
        }
        const trueMass = materialById(id).density * h ** 3;
        const mass = Math.max(trueMass, tuning.massSafety * sumK * dt * dt);
        nodeU.set([id, groupOf(x, y, z), count, 0], i * 4);
        nodeF.set([1 / (mass * h), trueMass / (mass * h), 0, 0], i * 4);
      }

  return { n, h, dt, state, nbr, plastic, nodeU, nodeF, mats, out, cell };
}

/** A solid box of one material. */
export function boxGrid(nx: number, ny: number, nz: number, materialId: number): VoxelGrid {
  return { nx, ny, nz, cells: new Uint8Array(nx * ny * nz).fill(materialId) };
}

/** Same hash in solver.wgsl: a repeatable 0..1 value per bond, the same seen from either end. */
export function bondNoise(i: number, j: number): number {
  const a = Math.min(i, j), b = Math.max(i, j);
  return lowbias32((a ^ lowbias32(b)) >>> 0) / 4294967296;
}

function lowbias32(x: number): number {
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
