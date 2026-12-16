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

  it("stands the press frame around the cube, with the platen on top of it", () => {
    for (const n of [4, 10]) {
      const view = createRigView(pressTest({ materialId: 6, size: [n, n, n] }));
      view.update(1);
      view.group.updateMatrixWorld(true);
      const bounds = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
      const voxels = view.voxels as THREE.InstancedMesh;
      voxels.computeBoundingBox();
      const cube = voxels.boundingBox!.clone().applyMatrix4(view.voxels.matrixWorld);
      const parts = new Map<string, THREE.Box3>();
      view.group.traverse((o) => { if (o.name.startsWith("press-")) parts.set(o.name, bounds(o)); });
      const voxel = view.group.scale.x;
      const mid = cube.getCenter(new THREE.Vector3());
      for (const name of ["press-base", "press-beam", "press-platen"]) {
        const c = parts.get(name)!.getCenter(new THREE.Vector3());
        expect(c.x, `${name} x`).toBeCloseTo(mid.x, 6);
        expect(c.z, `${name} z`).toBeCloseTo(mid.z, 6);
      }
      // Room for the cube to bulge: 40% shorter is 1.29 times as wide.
      const width = cube.max.x - cube.min.x;
      expect(parts.get("press-right")!.min.x - parts.get("press-left")!.max.x).toBeGreaterThan(1.3 * width);
      expect(parts.get("press-left")!.max.x - parts.get("press-left")!.min.x).toBeGreaterThan(0.005); // 5 mm, or it cannot be seen
      expect(parts.get("press-base")!.min.y).toBeCloseTo(0, 6);
      expect(cube.min.y).toBeCloseTo(parts.get("press-base")!.max.y, 6);
      expect(parts.get("press-platen")!.min.y - cube.max.y).toBeLessThan(voxel * 0.01);
      expect(parts.get("press-platen")!.min.y).toBeGreaterThanOrEqual(cube.max.y - 1e-6);
      view.dispose();
    }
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
