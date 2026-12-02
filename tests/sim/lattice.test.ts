import { describe, expect, test } from "vitest";
import { bondNoise, boxGrid, buildLattice, SLOT_COUNT, SLOTS } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";
import { dogBoneGrid, smoothRamp } from "../../src/sim/experiments";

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

describe("dogBoneGrid", () => {
  test("has full-width ends, a narrow gauge and a one-row-per-voxel taper", () => {
    const g = dogBoneGrid(3, 10, 2, 2, 1);
    expect([g.nx, g.ny, g.nz]).toEqual([7, 18, 7]);
    const rowCount = (y: number) => { let c = 0; for (let z = 0; z < g.nz; z++) for (let x = 0; x < g.nx; x++) if (g.cells[x + g.nx * (y + g.ny * z)]) c++; return c; };
    expect(rowCount(0)).toBe(49);
    expect(rowCount(2)).toBe(49);
    expect(rowCount(3)).toBe(25);
    expect(rowCount(4)).toBe(9);
    expect(rowCount(9)).toBe(9);
    expect(rowCount(17)).toBe(49);
  });
});

describe("smoothRamp", () => {
  test("eases from 0 to 1 and stays at 1", () => {
    expect(smoothRamp(0, 100)).toBe(0);
    expect(smoothRamp(50, 100)).toBeCloseTo(0.5);
    expect(smoothRamp(100, 100)).toBe(1);
    expect(smoothRamp(5, 0)).toBe(1);
  });
});
