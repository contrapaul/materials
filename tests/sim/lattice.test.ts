import { describe, expect, test } from "vitest";
import { bondNoise, boxGrid, buildLattice, SLOT_COUNT, SLOTS } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";

describe("lattice", () => {
  const steel = materialByName("mild steel").id;
  const L = buildLattice(boxGrid(3, 3, 3, steel), 0.001);

  test("one node per voxel, 18 bonds in the middle", () => {
    expect(L.n).toBe(27);
    const centre = 13; // x 1, y 1, z 1
    expect(L.nodeU[centre * 4 + 2]).toBe(18);
  });

  test("every bond is seen from both ends", () => {
    for (let i = 0; i < L.n; i++)
      for (let s = 0; s < SLOT_COUNT; s++) {
        const j = L.nbr[i * SLOT_COUNT + s];
        if (j < 0) continue;
        expect(L.nbr[j * SLOT_COUNT + (s ^ 1)]).toBe(i);
      }
  });

  test("opposite slots point opposite ways", () => {
    for (let s = 0; s < SLOT_COUNT; s += 2)
      expect(SLOTS[s].map((v, k) => v + SLOTS[s + 1][k])).toEqual([0, 0, 0]);
  });

  test("bond noise is the same from either end and stays in 0..1", () => {
    for (let i = 0; i < 50; i++) {
      const a = bondNoise(i, i * 7 + 3);
      expect(a).toBe(bondNoise(i * 7 + 3, i));
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    }
  });
});
