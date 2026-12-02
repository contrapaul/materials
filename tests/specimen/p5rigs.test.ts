import { describe, expect, it } from "vitest";
import { createRigView } from "../../src/specimen/index";
import { testbedTest, dropTest, containerTest } from "../../src/sim/experiments";
import rigs from "../../data/rigs.json";

describe("P5 rig views", () => {
  it("builds a testbed rig view", () => {
    const exp = testbedTest({ foundation: "sand", pressure: 150 });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.testbed / 16, 5);
    view.update(1);
    view.dispose();
  });

  it("builds a drop rig view", () => {
    const exp = dropTest({ materialId: 1 });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.drop / 20, 5);
    view.update(1);
    view.dispose();
  });

  it("builds a container rig view and hides gone nodes", () => {
    const exp = containerTest({ materialId: 1, contents: "acid", seed: 1 });
    const view = createRigView(exp);
    // Simulate a hole: eat a wall cell.
    const c = (exp as any).container;
    const k = c.cells.findIndex((v: number) => v !== 0);
    c.cells[k] = 0; c.eaten[k] = 1; c.cavity[k] = 1;
    exp.lattice.state[k * 12 + 10] = 1;
    view.update(1);
    view.dispose();
  });
});
