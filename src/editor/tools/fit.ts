import type { Vec3 } from "../../core/types";

// Pure fit-the-door search: given a point inside a doorway (1 m above the
// floor) and a cast function, find the jambs, lintel and wall thickness and
// make a door box that fills the opening. The cast function is the only
// world-dependent part: (origin, dir, max) => distance | null.

export type Cast = (origin: Vec3, dir: Vec3, max: number) => number | null;

export interface FittedDoor {
  pos: Vec3;
  size: Vec3;
}

const MAX_HORIZONTAL = 10;
const MAX_UP = 4;
const MIN_UP = 1.5;
const DEFAULT_THICKNESS = 0.2;

const MIN_WIDTH = 0.4;
const MAX_WIDTH = 3;
/** How far either side of the click the wall line is searched for, m. */
const REACH = 1.5;
const STEP = 0.02;

/** point: 1 m above the floor, inside the doorway or up to REACH from it
 *  (a click through a doorway lands on the floor beyond it). */
export function fitOpening(point: Vec3, cast: Cast): FittedDoor | null {
  // For each way a wall can run, slide across the wall line and find the
  // run of positions where both jambs are hit, MIN_WIDTH to MAX_WIDTH
  // apart: that run is the wall's thickness, its middle the door's plane.
  let best: { axis: "x" | "z"; lo: number; hi: number } | null = null;
  for (const axis of ["x", "z"] as const) {
    const along: Vec3 = axis === "x" ? [1, 0, 0] : [0, 0, 1];
    const at = (n: number): Vec3 => axis === "x" ? [point[0], point[1], point[2] + n] : [point[0] + n, point[1], point[2]];
    const gap = (n: number) => {
      const o = at(n);
      const plus = cast(o, along, MAX_HORIZONTAL);
      const minus = cast(o, [-along[0], 0, -along[2]], MAX_HORIZONTAL);
      if (plus === null || minus === null) return false;
      const w = plus + minus;
      return w >= MIN_WIDTH && w <= MAX_WIDTH;
    };
    // The run nearest the click.
    for (let k = 0; k * STEP <= REACH; k++) {
      for (const n of k === 0 ? [0] : [-k * STEP, k * STEP]) {
        if (!gap(n)) continue;
        let lo = n, hi = n;
        while (lo - STEP >= -REACH - 1e-9 && gap(lo - STEP)) lo -= STEP;
        while (hi + STEP <= REACH + 1e-9 && gap(hi + STEP)) hi += STEP;
        // Sharpen each edge to a millimetre: the faces rarely sit on the grid.
        const edge = (inside: number, outside: number) => {
          for (let i = 0; i < 6; i++) { const m = (inside + outside) / 2; if (gap(m)) inside = m; else outside = m; }
          return inside;
        };
        lo = edge(lo, lo - STEP);
        hi = edge(hi, hi + STEP);
        if (!best || Math.abs(n) < Math.min(Math.abs(best.lo), Math.abs(best.hi))) best = { axis, lo, hi };
        k = Infinity;
        break;
      }
    }
  }
  if (!best) return null;

  const mid = (best.lo + best.hi) / 2;
  const o: Vec3 = best.axis === "x" ? [point[0], point[1], point[2] + mid] : [point[0] + mid, point[1], point[2]];
  const along: Vec3 = best.axis === "x" ? [1, 0, 0] : [0, 0, 1];
  const plus = cast(o, along, MAX_HORIZONTAL)!;
  const minus = cast(o, [-along[0], 0, -along[2]], MAX_HORIZONTAL)!;
  const width = plus + minus;
  // A run one step long is a wall seen edge on; give it the usual thickness.
  const thickness = best.hi - best.lo >= STEP ? best.hi - best.lo : DEFAULT_THICKNESS;

  const up = cast(o, [0, 1, 0], MAX_UP);
  if (up === null) return null;
  const height = 1 + up; // o is 1 m above the floor
  if (height < MIN_UP || height > 3.2) return null;

  const floorY = o[1] - 1;
  const shift = (plus - minus) / 2;
  const pos: Vec3 = best.axis === "x"
    ? [o[0] + shift, floorY + height / 2, o[2]]
    : [o[0], floorY + height / 2, o[2] + shift];
  const size: Vec3 = best.axis === "x" ? [width, height, thickness] : [thickness, height, width];
  return { pos, size };
}
