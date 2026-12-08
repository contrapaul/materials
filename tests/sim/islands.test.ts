import { describe, expect, test } from "vitest";
import { boxGrid, buildLattice, SLOT_COUNT, STATE_STRIDE, type Lattice } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";
import { findIslands } from "../../src/sim/islands";

const steel = materialByName("mild steel").id;

/** Break every bond for which cut(i, j) is true, from both ends. */
function cut(L: Lattice, fn: (i: number, j: number) => boolean) {
  for (let i = 0; i < L.n; i++)
    for (let s = 0; s < SLOT_COUNT; s++) {
      const j = L.nbr[i * SLOT_COUNT + s]!;
      if (j >= 0 && fn(i, j)) L.nbr[i * SLOT_COUNT + s] = -1;
    }
}

describe("findIslands", () => {
  test("an unbroken block is one piece", () => {
    const L = buildLattice(boxGrid(3, 3, 3, steel), 0.002);
    const isl = findIslands(L);
    expect(isl.length).toBe(1);
    expect(isl[0]!.nodes.length).toBe(27);
    // 27 voxels of 2 mm steel at the table density.
    const rho = materialByName("mild steel").density;
    expect(isl[0]!.mass).toBeCloseTo(27 * rho * 0.002 ** 3, 8);
  });

  test("a bar cut in two is two pieces; the moving half keeps its energy at true mass", () => {
    const L = buildLattice(boxGrid(4, 1, 1, steel), 0.002);
    const x = (i: number) => L.cell[i * 3]!;
    cut(L, (i, j) => (x(i) < 2) !== (x(j) < 2));
    for (let i = 0; i < L.n; i++) if (x(i) >= 2) L.state[i * STATE_STRIDE + 4] = 1; // 1 voxel per second
    const isl = findIslands(L);
    expect(isl.map((p) => p.nodes.length)).toEqual([2, 2]);
    const moving = isl.find((p) => p.nodes.some((i) => x(i) === 3))!;
    const still = isl.find((p) => p !== moving)!;
    expect(still.velocity[0]).toBe(0);
    // Kinetic energy at the inertial mass equals kinetic energy at the true mass.
    let mI = 0;
    for (const i of moving.nodes) mI += 1 / (L.nodeF[i * 4]! * L.h);
    const vScaled = 1 * L.h;
    expect(0.5 * moving.mass * moving.velocity[0] ** 2).toBeCloseTo(0.5 * mI * vScaled ** 2, 12);
    expect(moving.velocity[0]).toBeGreaterThan(vScaled);
    expect(moving.centre[0]).toBeCloseTo(2.5);
  });

  test("one voxel knocked off a block; a driven node marks its piece pinned", () => {
    const L = buildLattice(boxGrid(3, 3, 3, steel), 0.002, (x, y) => (y === 0 && x === 0 ? 1 : 0));
    const corner = L.n - 1; // x 2, y 2, z 2
    cut(L, (i, j) => i === corner || j === corner);
    const isl = findIslands(L);
    expect(isl.map((p) => p.nodes.length)).toEqual([26, 1]);
    expect(isl[0]!.pinned).toBe(true);
    expect(isl[1]!.pinned).toBe(false);
  });

  test("a spinning piece reports its spin", () => {
    const L = buildLattice(boxGrid(3, 1, 1, steel), 0.002);
    // Ends move opposite ways in y: a turn about z.
    for (let i = 0; i < L.n; i++) L.state[i * STATE_STRIDE + 5] = L.cell[i * 3]! - 1;
    const [p] = findIslands(L);
    expect(p!.spin[2]).toBeGreaterThan(0);
    expect(Math.abs(p!.spin[0]) + Math.abs(p!.spin[1])).toBeLessThan(1e-9);
  });
});

import { impactTest } from "../../src/sim/experiments";
import tuning from "../../data/tuning.json";

describe("impact release (P11)", () => {
  test("the halves are thrown down and away from the notch", () => {
    const exp = impactTest({ materialId: steel });
    expect(exp.release).toBe("split");
    const at = (x: number) => ({ nodes: [0], mass: 1, centre: [x, 2, 2] as [number, number, number], pinned: true, velocity: [0, 0, 0] as [number, number, number], spin: [0, 0, 0] as [number, number, number] });
    expect(exp.throw!(at(3))).toEqual([-tuning.impactThrow, -tuning.impactThrow, 0]);
    expect(exp.throw!(at(18))).toEqual([tuning.impactThrow, -tuning.impactThrow, 0]);
  });
});
