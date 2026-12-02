import contentsData from "../../data/contents.json";
import tuning from "../../data/tuning.json";
import { materialById } from "./materials";

// Containers and their contents (PLAN.md 3.5). Pure, no solver: the walls
// are cells on a grid, the contents fill the cavity up to a level, and
// each wall cell the contents touch is eaten at the rate in
// data/contents.json. A cell that is eaten through is gone. When gone
// cells open a path from the contents to the outside, the contents drain
// through the lowest such hole (Torricelli: flow = 0.6 A sqrt(2 g dh))
// and pour out as a stream the rig view draws.
//
// Two clocks: while the walls hold, a step is days (corrosion is slow);
// once a hole leaks, a step is a fraction of a second, so the pour plays
// out at its real speed.

export interface Contents {
  id: string;
  name: string;
  colour: string;
  density: number;
  rust: string;
  /** mm per year, by wall material name. */
  attacks: Record<string, number>;
}

export const CONTENTS: Contents[] = contentsData.contents as Contents[];

export function contentsById(id: string): Contents {
  const c = CONTENTS.find((x) => x.id === id);
  if (!c) throw new Error(`unknown contents ${id}`);
  return c;
}

/** Seeded, repeatable 0..1 numbers (mulberry32). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Container {
  nx: number;
  ny: number;
  nz: number;
  /** Voxel edge, m. */
  h: number;
  /** Wall material id per cell, 0 for none (cavity, outside or gone). */
  cells: Uint8Array;
  /** Per cell: how far it has been eaten through, 0 to 1. */
  eaten: Float32Array;
  /** Per cell: a fixed 0.7 to 1.3 speed factor, so holes start in
   *  places (pits), not as even layers. */
  pit: Float32Array;
  /** Per cell: 1 when it is part of the cavity (inside the walls). */
  cavity: Uint8Array;
  contents: Contents;
  /** Top of the contents, in cells above the cavity floor's bottom face
   *  (y in grid units, 0 = bottom of the grid). */
  level: number;
  /** Simulated seconds. */
  time: number;
  /** Mass of wall eaten so far, kg. */
  lost: number;
  /** Holes the contents are leaking through: cell index of the gone
   *  cell, lowest first. Empty while the walls hold. */
  holes: number[];
  /** Flow out now, m3/s. */
  flow: number;
}

/** An open-topped box: outer size in cells, walls one cell thick, filled
 *  to fill (0..1) of its inside height. */
export function boxContainer(o: {
  materialId: number; contents: string; size?: [number, number, number]; h?: number; fill?: number; seed?: number;
}): Container {
  const [nx, ny, nz] = o.size ?? [8, 10, 8];
  const n = nx * ny * nz;
  const cells = new Uint8Array(n), cavity = new Uint8Array(n);
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const c = x + nx * (y + ny * z);
        const wall = y === 0 || x === 0 || z === 0 || x === nx - 1 || z === nz - 1;
        if (wall) cells[c] = o.materialId;
        else cavity[c] = 1;
      }
  const rand = prng(o.seed ?? 1);
  const pit = new Float32Array(n);
  for (let i = 0; i < n; i++) pit[i] = 0.7 + 0.6 * rand();
  return {
    nx, ny, nz, h: o.h ?? 0.005, cells, eaten: new Float32Array(n), pit, cavity,
    contents: contentsById(o.contents),
    level: 1 + (ny - 1) * (o.fill ?? 0.8),
    time: 0, lost: 0, holes: [], flow: 0,
  };
}

const NBR: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Is the cell wet: open (not wall), in the cavity or gone, and below the
 *  contents' level, and joined to the contents? Cells a hole opened join
 *  the cavity when they are eaten through. */
function wet(c: Container, x: number, y: number, z: number): boolean {
  if (x < 0 || y < 0 || z < 0 || x >= c.nx || y >= c.ny || z >= c.nz) return false;
  const i = x + c.nx * (y + c.ny * z);
  return c.cavity[i] === 1 && y < c.level;
}

/** Corrosion rate of a wall cell's material in these contents, cells per second. */
function rate(c: Container, materialId: number): number {
  const mmPerYear = c.contents.attacks[materialById(materialId).name] ?? 0;
  return mmPerYear / 1000 / (365.25 * 24 * 3600) / c.h;
}

/** The fastest attack rate on any wall cell, cells per second (0: none). */
export function fastestRate(c: Container): number {
  let r = 0;
  for (let i = 0; i < c.cells.length; i++) if (c.cells[i]) r = Math.max(r, rate(c, c.cells[i]!));
  return r;
}

/** Longest a drain may run in one step, s. The step that opens the first
 *  hole is a slow one (days), and draining over all of it emptied the
 *  can in one frame, so nobody saw it pour. */
export const MAX_DRAIN_DT = 1 / 60;

/** Advance by dt seconds: eat the wet walls, then drain through any hole
 *  (for at most MAX_DRAIN_DT). */
export function stepContainer(c: Container, dt: number) {
  const { nx, ny, nz } = c;
  if (c.level > 0) {
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const i = x + nx * (y + ny * z);
          const m = c.cells[i]!;
          if (!m) continue;
          let faces = 0;
          for (const [dx, dy, dz] of NBR) if (wet(c, x + dx, y + dy, z + dz)) faces++;
          if (!faces) continue;
          const r = rate(c, m);
          if (!r) continue;
          const before = c.eaten[i]!;
          const after = Math.min(1, before + r * c.pit[i]! * faces * dt);
          c.eaten[i] = after;
          c.lost += (after - before) * materialById(m).density * c.h ** 3;
          if (after >= 1) {
            c.cells[i] = 0;
            c.cavity[i] = 1; // the contents move into the gap
          }
        }
  }
  c.holes = findHoles(c);
  c.flow = 0;
  if (c.holes.length && c.level > 0) {
    const hole = c.holes[0]!;
    const hy = Math.floor(hole / nx) % ny;
    const dh = Math.max(0, c.level - (hy + 0.5)) * c.h;
    // Every hole at the lowest hole's height drains together.
    const area = c.holes.filter((k) => Math.floor(k / nx) % ny === hy).length * c.h * c.h;
    c.flow = 0.6 * area * Math.sqrt(2 * tuning.gravity * dh);
    const floor = (nx - 2) * (nz - 2) * c.h * c.h;
    c.level = Math.max(hy + 0.5, c.level - (c.flow * Math.min(dt, MAX_DRAIN_DT)) / floor / c.h);
    if (c.level - (hy + 0.5) < 1e-3) { c.level = hy; c.flow = 0; }
  }
  c.time += dt;
}

/** Gone cells in the outer wall below the level that the contents reach:
 *  a path from them to the outside. Lowest first. */
export function findHoles(c: Container): number[] {
  const { nx, ny, nz } = c;
  const out: number[] = [];
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const i = x + nx * (y + ny * z);
        // A cell of the original outer shell that is no longer wall and is
        // joined to the contents leaks; the outer shell faces the outside.
        const shell = y === 0 || x === 0 || z === 0 || x === nx - 1 || z === nz - 1;
        if (!shell || c.cells[i] || !c.cavity[i] || y >= c.level) continue;
        out.push(i);
      }
  return out.sort((a, b) => (Math.floor(a / nx) % ny) - (Math.floor(b / nx) % ny));
}

/** Volume of contents left, m3. */
export function contentsVolume(c: Container): number {
  return Math.max(0, c.level - 1) * (c.nx - 2) * (c.nz - 2) * c.h ** 3;
}
