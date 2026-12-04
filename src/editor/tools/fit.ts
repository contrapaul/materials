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

export function fitOpening(point: Vec3, cast: Cast): FittedDoor | null {
  const [px, py, pz] = point;
  const castAt = (dir: Vec3, max: number) => cast([px, py, pz], dir, max);

  // Try each horizontal axis as the wall axis. Axis x: wall runs along x,
  // jambs in +x and -x. Axis z likewise.
  let wallAxis: "x" | "z" | null = null;
  let dPlus = 0;
  let dMinus = 0;
  let width = Infinity;
  for (const axis of ["x", "z"] as const) {
    const plus = axis === "x" ? castAt([1, 0, 0], MAX_HORIZONTAL) : castAt([0, 0, 1], MAX_HORIZONTAL);
    const minus = axis === "x" ? castAt([-1, 0, 0], MAX_HORIZONTAL) : castAt([0, 0, -1], MAX_HORIZONTAL);
    if (plus === null || minus === null) continue;
    const total = plus + minus;
    if (total < width) {
      width = total;
      wallAxis = axis;
      dPlus = plus;
      dMinus = minus;
    }
  }
  if (wallAxis === null) return null;
  // A doorway is a small gap; anything wider is not a door to fit.
  if (width > 3) return null;

  // Up to the lintel.
  const up = castAt([0, 1, 0], MAX_UP);
  if (up === null || up < 0.5) return null;

  // Normal axis is the one along which the wall runs the thin way.
  const normalAxis: "x" | "z" = wallAxis === "x" ? "z" : "x";
  const nDir: Vec3 = normalAxis === "x" ? [1, 0, 0] : [0, 0, 1];
  const nPlus = castAt(nDir, MAX_HORIZONTAL);
  const nMinus = castAt([-nDir[0], 0, -nDir[2]] as Vec3, MAX_HORIZONTAL);
  const thickCandidates = [nPlus, nMinus].filter((v): v is number => v !== null && v > 0.02 && v < 3);
  const thickness = thickCandidates.length > 0 ? Math.min(...thickCandidates) : DEFAULT_THICKNESS;

  const floorY = py - 1; // the click is 1 m above the floor
  const height = 1 + up;
  if (height < MIN_UP || height > 3.2) return null;

  const pos: Vec3 = [0, 0, 0];
  if (wallAxis === "x") {
    pos[0] = px + (dPlus - dMinus) / 2;
    pos[1] = floorY + height / 2;
    pos[2] = pz;
  } else {
    pos[0] = px;
    pos[1] = floorY + height / 2;
    pos[2] = pz + (dPlus - dMinus) / 2;
  }

  const size: Vec3 = wallAxis === "x" ? [width, height, thickness] : [thickness, height, width];
  return { pos, size };
}
