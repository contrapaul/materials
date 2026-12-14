import { bondNoise, SLOT_COUNT, type Lattice } from "./lattice";

// Breaking a specimen where its curve says it breaks (curves.ts). Each
// function cuts bonds in lattice.nbr from both ends and returns the cut
// slots (node * SLOT_COUNT + slot), so the GPU solver can cut the same
// ones in its own copy (Benches.runGpu). Pure: no DOM.

/** Cuts every bond between a node whose original cell is at or below
 *  `at` along `axis` and one above it: a clean plane through the piece. */
export function cutPlane(L: Lattice, axis: 0 | 1 | 2, at: number): number[] {
  const cut: number[] = [];
  for (let i = 0; i < L.n; i++) {
    if (L.cell[i * 3 + axis]! > at) continue;
    for (let s = 0; s < SLOT_COUNT; s++) {
      const j = L.nbr[i * SLOT_COUNT + s]!;
      if (j < 0 || L.cell[j * 3 + axis]! <= at) continue;
      cut.push(...cutBond(L, i, s, j));
    }
  }
  return cut;
}

/** Breaks the piece into chunks about `size` voxels across (the same
 *  every run): one seed point in each size-cubed cell of space, placed at
 *  random inside it; each voxel joins its nearest seed, and every bond
 *  between two chunks is cut. A crushed block falls apart as rubble. */
export function crumble(L: Lattice, size: number): number[] {
  const seed = (gx: number, gy: number, gz: number, axis: number) =>
    bondNoise(((gx * 73856093) ^ (gy * 19349663)) >>> 0, ((gz * 83492791) >>> 0) + axis);
  const chunk = new Int32Array(L.n);
  for (let i = 0; i < L.n; i++) {
    const x = L.cell[i * 3]!, y = L.cell[i * 3 + 1]!, z = L.cell[i * 3 + 2]!;
    const cx = Math.floor(x / size), cy = Math.floor(y / size), cz = Math.floor(z / size);
    let best = Infinity, id = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const gx = cx + dx, gy = cy + dy, gz = cz + dz;
          const sx = (gx + seed(gx, gy, gz, 0)) * size, sy = (gy + seed(gx, gy, gz, 1)) * size, sz = (gz + seed(gx, gy, gz, 2)) * size;
          const d = (x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2;
          if (d < best) { best = d; id = ((gx + 512) * 1024 + (gy + 512)) * 1024 + (gz + 512); }
        }
    chunk[i] = id;
  }
  const cut: number[] = [];
  for (let i = 0; i < L.n; i++)
    for (let s = 0; s < SLOT_COUNT; s++) {
      const j = L.nbr[i * SLOT_COUNT + s]!;
      if (j > i && chunk[j] !== chunk[i]) cut.push(...cutBond(L, i, s, j));
    }
  return cut;
}

function cutBond(L: Lattice, i: number, s: number, j: number): [number, number] {
  const a = i * SLOT_COUNT + s, b = j * SLOT_COUNT + (s ^ 1);
  L.nbr[a] = -1;
  L.nbr[b] = -1;
  return [a, b];
}
