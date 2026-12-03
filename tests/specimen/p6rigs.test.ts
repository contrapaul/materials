import { describe, expect, it } from "vitest";
import { createRigView } from "../../src/specimen/index";
import { layupTest } from "../../src/sim/experiments";
import { smartTest } from "../../src/sim/smart";
import rigs from "../../data/rigs.json";

describe("P6 rig views", () => {
  it("builds a layup view with the tensile machine", () => {
    const exp = layupTest({ fibreId: 1, layup: "0" });
    const view = createRigView(exp);
    expect(view.group).toBeDefined();
    view.update(1);
    view.dispose();
  });

  it.each(["piezo", "shapeMemory", "photochromic", "mrFluid", "erFluid", "thermoelectric"] as const)(
    "builds a smart %s rig view", (behaviour) => {
    const exp = smartTest({ behaviour, choice: 0 });
    const view = createRigView(exp);
    expect(view.group).toBeDefined();
    view.update(1);
    view.dispose();
  });

  it("builds the smart view at the display height", () => {
    const exp = smartTest({ behaviour: "piezo", choice: 1 });
    const view = createRigView(exp);
    // The 10-voxel disc is under smartMinVoxels, so it keeps the minimum scale.
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.smart / Math.max(10, rigs.smartMinVoxels), 5);
    view.update(1);
    view.dispose();
  });
});
