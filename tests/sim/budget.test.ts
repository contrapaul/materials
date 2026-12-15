import { describe, expect, test } from "vitest";
import tuning from "../../data/tuning.json";
import { boxGrid, buildLattice } from "../../src/sim/lattice";
import { pressTest, tensileTest } from "../../src/sim/experiments";
import { materialByName } from "../../src/sim/materials";

// A hard cap on lattice size (data/tuning.json maxVoxels): past it the
// solver cannot keep the frame rate, so a specimen that big is refused
// with a clear error rather than run slowly.
describe("voxel budget", () => {
  const steel = materialByName("mild steel").id;

  test("a lattice over the budget is refused, naming the budget", () => {
    const side = Math.ceil(Math.cbrt(tuning.maxVoxels + 1));
    expect(() => buildLattice(boxGrid(side, side, side, steel), 0.001)).toThrow(/maxVoxels/);
  });

  test("the biggest bench specimens fit", () => {
    expect(() => pressTest({ materialId: steel, size: [32, 32, 32] })).not.toThrow();
    expect(() => tensileTest({ materialId: steel, width: 16, length: 96 })).not.toThrow();
  });
});
