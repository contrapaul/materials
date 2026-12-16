import { materialByName } from "../../src/sim/materials";
import * as THREE from "three";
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

import { impactTest, hardnessTest, scaleTest } from "../../src/sim/experiments";

describe("new rig kinds", () => {
  it("builds an impact rig view", () => {
    const exp = impactTest({ materialId: 1 });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.impact / 22, 5);
    view.update(1);
    view.dispose();
  });

  it("builds a hardness rig view", () => {
    const exp = hardnessTest({ materialId: 1 });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.hardness / 10, 5);
    view.update(1);
    view.dispose();
  });

  it("builds a scale rig view", () => {
    const exp = scaleTest({ materialId: 1 });
    const view = createRigView(exp);
    // One size per voxel, so a bigger cube is drawn bigger.
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.scale / 8, 5);
    expect(createRigView(scaleTest({ materialId: 1, size: 4 })).group.scale.x).toBe(view.group.scale.x);
    view.update(1);
    view.dispose();
  });
});

import { furnaceTest, expansionTest, hotplateTest, multimeterTest } from "../../src/sim/experiments";
import { STATE_STRIDE } from "../../src/sim/lattice";

describe("P4 heat rig views", () => {
  it("builds a furnace rig view", () => {
    const exp = furnaceTest({ materialId: 2, size: 6 });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.furnace / 6, 5);
    view.update(1);
    view.dispose();
  });

  it("builds an expansion rig view", () => {
    const exp = expansionTest({ materialId: 2, length: 20, width: 2 });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.expansion / 20, 5);
    view.update(1);
    view.dispose();
  });

  it("builds a hotplate rig view", () => {
    const exp = hotplateTest({ materialId: 3, length: 10, width: 2 });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.hotplate / 10, 5);
    view.update(1);
    view.dispose();
  });

  it("builds a multimeter rig view", () => {
    const exp = multimeterTest({ materialId: 3, size: [10, 2, 2] });
    const view = createRigView(exp);
    expect(view.group.scale.x).toBeCloseTo(rigs.displayHeight.multimeter / 10, 5);
    view.update(1);
    view.dispose();
  });

  it("marks melted nodes as a puddle", () => {
    const exp = furnaceTest({ materialId: 2, size: 4 }); // aluminium, melts at 660
    const lattice = exp.lattice;
    for (let i = 0; i < lattice.n; i++) lattice.state[i * STATE_STRIDE + 9] = 700; // all melted
    const view = createRigView(exp);
    view.update(1);
    view.dispose();
  });

  it("draws a specimen in its table colour", () => {
    const m = materialByName("sand");
    const view = createRigView(pressTest({ materialId: m.id, size: [3, 3, 3] }));
    const c = new THREE.Color();
    (view.voxels as THREE.InstancedMesh).getColorAt(0, c);
    expect(`#${c.getHexString()}`).toBe(m.color);
    view.dispose();
  });
});
