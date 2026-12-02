// Pure fill maths for the room's voxel layer. No DOM, no three: tested
// headless. All coordinates are voxel indices, inclusive on both ends.

import type { VoxelLayer, Vec3 } from "../../core/types";

export interface Fill {
  min: Vec3;
  max: Vec3;
  material: string;
}

const min = (a: Vec3, b: Vec3): Vec3 => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
const max = (a: Vec3, b: Vec3): Vec3 => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];

/** Adds a rectangular fill of voxels. The layer is mutated in place. */
export function addBox(layer: VoxelLayer, min: Vec3, max: Vec3, material: string): void {
  if (min[0] > max[0] || min[1] > max[1] || min[2] > max[2]) return;
  layer.fills.push({ min: [...min] as Vec3, max: [...max] as Vec3, material });
}

/** Removes the box [min, max] from every fill, splitting fills it cuts
 *  into at most six boxes each. Mutates the layer in place. */
export function removeBox(layer: VoxelLayer, min: Vec3, max: Vec3): void {
  const out: Fill[] = [];
  for (const fill of layer.fills) {
    if (fill.max[0] < min[0] || fill.min[0] > max[0]
      || fill.max[1] < min[1] || fill.min[1] > max[1]
      || fill.max[2] < min[2] || fill.min[2] > max[2]) {
      out.push(fill);
      continue;
    }
    // x-slabs (full y, z).
    if (min[0] > fill.min[0]) out.push({ min: [fill.min[0], fill.min[1], fill.min[2]], max: [min[0] - 1, fill.max[1], fill.max[2]], material: fill.material });
    if (max[0] < fill.max[0]) out.push({ min: [max[0] + 1, fill.min[1], fill.min[2]], max: [fill.max[0], fill.max[1], fill.max[2]], material: fill.material });
    // y-slabs within the clipped x range and full z.
    const xs = Math.max(fill.min[0], min[0]), xe = Math.min(fill.max[0], max[0]);
    if (min[1] > fill.min[1]) out.push({ min: [xs, fill.min[1], fill.min[2]], max: [xe, min[1] - 1, fill.max[2]], material: fill.material });
    if (max[1] < fill.max[1]) out.push({ min: [xs, max[1] + 1, fill.min[2]], max: [xe, fill.max[1], fill.max[2]], material: fill.material });
    // z-slabs within clipped x and y ranges.
    const ys = Math.max(fill.min[1], min[1]), ye = Math.min(fill.max[1], max[1]);
    if (min[2] > fill.min[2]) out.push({ min: [xs, ys, fill.min[2]], max: [xe, ye, min[2] - 1], material: fill.material });
    if (max[2] < fill.max[2]) out.push({ min: [xs, ys, max[2] + 1], max: [xe, ye, fill.max[2]], material: fill.material });
  }
  layer.fills = out;
}

/** The material of the fill containing (x, y, z), or null. */
export function materialAt(layer: VoxelLayer, x: number, y: number, z: number): string | null {
  for (const f of layer.fills) {
    if (x >= f.min[0] && x <= f.max[0] && y >= f.min[1] && y <= f.max[1] && z >= f.min[2] && z <= f.max[2]) return f.material;
  }
  return null;
}

/** Two fills share a face, aligned exactly (same span on the other two axes). */
function shareExactFace(a: Fill, b: Fill): boolean {
  for (let axis = 0; axis < 3; axis++) {
    const adjacent = a.max[axis] + 1 === b.min[axis] || b.max[axis] + 1 === a.min[axis];
    if (!adjacent) continue;
    let sameOther = true;
    for (let k = 0; k < 3; k++) {
      if (k === axis) continue;
      if (a.min[k] !== b.min[k] || a.max[k] !== b.max[k]) { sameOther = false; break; }
    }
    if (sameOther) return true;
  }
  return false;
}

/** Joins neighbouring same-material fills whose faces match exactly,
 *  repeating until nothing can merge. Mutates the layer in place. */
export function merge(layer: VoxelLayer): void {
  for (let changed = true; changed;) {
    changed = false;
    outer: for (let i = 0; i < layer.fills.length; i++) {
      for (let j = i + 1; j < layer.fills.length; j++) {
        const a = layer.fills[i], b = layer.fills[j];
        if (a.material !== b.material || !shareExactFace(a, b)) continue;
        layer.fills.splice(j, 1);
        layer.fills[i] = { min: min(a.min, b.min), max: max(a.max, b.max), material: a.material };
        changed = true;
        break outer;
      }
    }
  }
}

/** World position of voxel (x,y,z)'s corner. */
export function voxelToWorld(layer: VoxelLayer, c: Vec3): Vec3 {
  return [
    layer.origin[0] + c[0] * layer.size,
    layer.origin[1] + c[1] * layer.size,
    layer.origin[2] + c[2] * layer.size,
  ];
}

/** Voxel index of a world position. */
export function worldToVoxel(layer: VoxelLayer, p: Vec3): Vec3 {
  // Round to 1e-6 voxel first: (-4.9 - 5.2) / 0.1 is -101.00000000000001,
  // which would floor into the wrong voxel.
  const f = (i: 0 | 1 | 2) => Math.floor(Math.round(((p[i] - layer.origin[i]) / layer.size) * 1e6) / 1e6);
  return [f(0), f(1), f(2)];
}

/** The connected same-material region containing a voxel: BFS over fills
 *  that touch each other along a shared face. Returns the fills. */
export function regionOf(layer: VoxelLayer, voxel: Vec3): Fill[] {
  const material = materialAt(layer, voxel[0], voxel[1], voxel[2]);
  if (!material) return [];
  const visited = new Set<number>();
  const queue: number[] = [];
  for (let i = 0; i < layer.fills.length; i++) {
    const f = layer.fills[i]!;
    if (f.material === material && voxel[0] >= f.min[0] && voxel[0] <= f.max[0]
      && voxel[1] >= f.min[1] && voxel[1] <= f.max[1] && voxel[2] >= f.min[2] && voxel[2] <= f.max[2]) {
      visited.add(i); queue.push(i);
    }
  }
  while (queue.length) {
    const i = queue.shift()!;
    const a = layer.fills[i]!;
    for (let j = 0; j < layer.fills.length; j++) {
      if (visited.has(j)) continue;
      const b = layer.fills[j]!;
      if (b.material !== material) continue;
      if (touchingFace(a, b)) { visited.add(j); queue.push(j); }
    }
  }
  return [...visited].map((i) => layer.fills[i]!);
}

/** Two fills touch along a face (any amount of overlap on the other axes). */
function touchingFace(a: Fill, b: Fill): boolean {
  for (let axis = 0; axis < 3; axis++) {
    const gap = Math.max(b.min[axis] - a.max[axis], a.min[axis] - b.max[axis]);
    if (gap !== 1) continue; // they must be exactly adjacent
    let overlap = true;
    for (let k = 0; k < 3; k++) {
      if (k === axis) continue;
      if (Math.min(a.max[k], b.max[k]) < Math.max(a.min[k], b.min[k])) { overlap = false; break; }
    }
    if (overlap) return true;
  }
  return false;
}

/** Replaces the material of the region containing voxel with `material`.
 *  Returns true if anything changed. */
export function bucketFill(layer: VoxelLayer, voxel: Vec3, material: string): boolean {
  const region = regionOf(layer, voxel);
  if (!region.length) return false;
  if (region[0]!.material === material) return false;
  for (const f of region) f.material = material;
  merge(layer);
  return true;
}
