import data from "../../data/scratch.json";
import { boxGrid, buildLattice, STATE_STRIDE } from "./lattice";
import { defaultParams } from "./params";
import { materialById } from "./materials";
import type { Experiment } from "./experiments";

// The scratch test on the hardness bench. A rule, not lattice mechanics
// (the solvers have no contact with a moving tool): a 90 degree diamond
// stylus at a set load slides along the block and cuts a V groove of width
// w = sqrt(8 F / (pi H)), the scratch hardness relation, with H the
// material's hardness as the indenter measures it. Too light a load on a
// hard material cuts nothing. Cut cells get damage 1 and state float 10
// set to 1 (gone), as the container's eaten walls do; the bench turns
// them to dust.
// Numbers in data/scratch.json.

export const SCRATCH = data as unknown as {
  h: number;
  size: [number, number, number];
  start: number;
  end: number;
  frames: number;
  choices: { label: string; load: number }[];
};

/** Groove width in metres for a load in newtons on a hardness in HV. */
export function grooveWidth(load: number, hv: number): number {
  const H = hv * 9.80665e6; // HV is kgf per mm2; this is Pa
  return Math.sqrt((8 * load) / (Math.PI * H));
}

export interface ScratchState {
  /** N */
  load: number;
  /** How far the stylus has slid, mm. */
  x: number;
  /** The rule's groove width and depth, mm. */
  width: number;
  depth: number;
  /** Cells cut so far. */
  removed: number;
  status: "scratching" | "done";
}

export type ScratchExperiment = Experiment & { scratch: ScratchState };

export interface ScratchOptions {
  materialId: number;
  /** N */
  load: number;
}

export function scratchTest(o: ScratchOptions): ScratchExperiment {
  const [nx, ny, nz] = SCRATCH.size;
  const { h, start, end, frames } = SCRATCH;
  const lattice = buildLattice(boxGrid(nx, ny, nz, o.materialId), h, (_x, y) => (y === 0 ? 1 : 0));
  const params = defaultParams();
  params.gravity = [0, 0, 0];

  const hv = materialById(o.materialId).hardness ?? Infinity;
  const w = grooveWidth(o.load, hv) / h; // voxels
  const d = w / 2;
  // Node per cell, and which (y, z) cells of a column lie inside the groove.
  const node = new Int32Array(nx * ny * nz).fill(-1);
  for (let i = 0; i < lattice.n; i++) {
    const [x, y, z] = [lattice.cell[i * 3]!, lattice.cell[i * 3 + 1]!, lattice.cell[i * 3 + 2]!];
    node[x + nx * (y + ny * z)] = i;
  }
  const inside: [number, number][] = [];
  for (let y = 1; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      const dy = ny - 1 - y + 0.5;
      const dz = Math.abs(z + 0.5 - nz / 2);
      if (dy < d - dz) inside.push([y, z]);
    }
  }
  const topCut = inside.filter(([y]) => y === ny - 1).length;

  let frame = 0;
  let cutTo = start; // columns below this are cut
  const exp: ScratchExperiment = {
    kind: "hardness",
    lattice,
    solverless: true,
    units: { x: "mm", y: "mm" },
    specimen: { area: nz * nx * h * h, volume: lattice.n * h ** 3 },
    done: false,
    scratch: { load: o.load, x: 0, width: w * h * 1000, depth: d * h * 1000, removed: 0, status: "scratching" },
    next() {
      frame++;
      const tip = start + ((end - start) * frame) / frames;
      const s = exp.scratch;
      for (; cutTo < end && cutTo + 0.5 <= tip; cutTo++) {
        for (const [y, z] of inside) {
          const i = node[cutTo + nx * (y + ny * z)]!;
          if (i < 0 || lattice.state[i * STATE_STRIDE + 10] === 1) continue;
          lattice.state[i * STATE_STRIDE + 3] = 1;
          lattice.state[i * STATE_STRIDE + 10] = 1;
          s.removed++;
        }
      }
      s.x = (tip - start) * h * 1000;
      if (frame >= frames) { exp.done = true; s.status = "done"; }
      return params;
    },
    read() {
      // The groove as seen from above, behind the stylus: cut cells across
      // the top row, so it reads in whole voxels as a microscope would.
      const cut = cutTo > start ? topCut : 0;
      return { strain: exp.scratch.x, stress: cut * h * 1000 };
    },
  };
  return exp;
}
