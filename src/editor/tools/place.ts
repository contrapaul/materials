import type { Vec3 } from "../../core/types";

// Pure placement maths for the place tools. No three.js, no DOM.

export function snap(v: number, step = 0.1): number {
  return Math.round(Math.round(v / step) * step * 1000) / 1000;
}

export interface SnapVec {
  x: number; y: number; z: number;
}

/** A box sitting on the clicked surface. `size` is full [sx, sy, sz].
 *  The dominant normal axis sets how far the box centre is from the surface. */
export function sitOnSurface(point: SnapVec, normal: SnapVec, size: Vec3): Vec3 {
  const ax = Math.abs(normal.x), ay = Math.abs(normal.y), az = Math.abs(normal.z);
  const h = ax >= ay && ax >= az ? size[0] : ay >= az ? size[1] : size[2];
  const half = h / 2;
  return [
    snap(point.x + normal.x * half),
    snap(point.y + normal.y * half),
    snap(point.z + normal.z * half),
  ];
}

/** Radians about Y (rounded to 90 degrees) whose +z direction points from the
 *  object toward `towards` (the camera or the room side). */
export function facingToward(object: SnapVec, towards: SnapVec): number {
  const dx = towards.x - object.x;
  const dz = towards.z - object.z;
  if (Math.hypot(dx, dz) < 1e-6) return 0;
  return Math.round(Math.atan2(dx, dz) / (Math.PI / 2)) * (Math.PI / 2);
}

/** A light placed `offset` metres out from the clicked surface. */
export function lightPos(point: SnapVec, normal: SnapVec, offset = 0.3): Vec3 {
  return [
    snap(point.x + normal.x * offset),
    snap(point.y + normal.y * offset),
    snap(point.z + normal.z * offset),
  ];
}

/** A door standing on the floor, turned to the wall it was clicked on.
 *  `size` is always full [w, h, d]; the wall side decides which axis is the
 *  thin one. */
export function doorPlacement(point: SnapVec, normal: SnapVec): { pos: Vec3; size: Vec3 } {
  const thinX = Math.abs(normal.x) >= Math.abs(normal.z);
  const size: Vec3 = thinX ? [0.2, 2.1, 1.0] : [1.0, 2.1, 0.2];
  return {
    pos: [snap(point.x + normal.x * 0.1), 1.05, snap(point.z + normal.z * 0.1)],
    size,
  };
}

/** Bench top size for a floor click, like the training room's benches. */
export const BENCH_TOP_SIZE: Vec3 = [2.4, 0.9, 0.9];

/** Bench placement. On the floor the benchmark pose also makes a bench-top
 *  prim under the bench; elsewhere no prim is added. `facing` points from the
 *  bench toward the operator side (the side the camera is on; the tools do
 *  not see the camera, so they use the click normal, see the comment in
 *  tools/index.ts). */
export function benchPlacement(point: SnapVec, normal: SnapVec, cameraHint: SnapVec): {
  facing: number;
  benchPos: Vec3;
  topPrim: { pos: Vec3; size: Vec3 } | null;
} {
  const onFloor = normal.y > 0.5;
  const facing = facingToward(point, cameraHint);
  const benchPos: Vec3 = [snap(point.x), onFloor ? 0.9 : snap(point.y), snap(point.z)];
  const topPrim = onFloor
    ? { pos: [snap(point.x), 0.45, snap(point.z)] as Vec3, size: [...BENCH_TOP_SIZE] as Vec3 }
    : null;
  return { facing, benchPos, topPrim };
}
