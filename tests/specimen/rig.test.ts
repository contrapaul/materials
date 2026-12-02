import { describe, expect, it } from "vitest";
import { createRigView } from "../../src/specimen/index";
import { tensileTest, pressTest } from "../../src/sim/experiments";
import rigs from "../../data/rigs.json";

describe("createRigView", () => {
  it("builds a tensile rig view at the display height", () => {
    const exp = tensileTest({ materialId: 1, width: 4, length: 8 });
    const view = createRigView(exp);
    expect(view.group).toBeDefined();
    // model tallest dimension = 8 + 2*grip(3) = 14, displayed at 0.25 m
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.tensile / 14, 5);
    view.update(1.5);
    view.update(1);
    view.dispose();
  });

  it("builds a press rig view", () => {
    const exp = pressTest({ materialId: 6, size: [4, 5, 4] });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.press / 5, 5);
    view.update(1);
    view.dispose();
  });
});
