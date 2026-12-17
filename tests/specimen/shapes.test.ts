import { describe, expect, it } from "vitest";
import * as THREE from "three";
import baseline from "./shapes-baseline.json";
import {
  createPressMachine, createImpactMachine, createHardnessMachine, createScaleMachine,
  createFurnaceMachine, createExpansionMachine, createHotplateMachine, createMultimeterMachine,
  createTestbedMachine, createDropMachine, createContainerMachine,
} from "../../src/specimen/machines";
import { createTensileRig } from "../../src/specimen/tensile";
import { createLauncherRig } from "../../src/specimen/launcher";
import { createHelmetRig } from "../../src/specimen/helmet";
import { createMechanismRig } from "../../src/specimen/mechanisms";
import { createSmartRig } from "../../src/specimen/smart";
import { createBridgeRig } from "../../src/specimen/bridge";
import { createFurnitureRig } from "../../src/specimen/furniture";
import { helmetTest } from "../../src/sim/helmet";
import { mechanismTest } from "../../src/sim/mechanisms";
import { smartTest } from "../../src/sim/smart";
import { bridgeTest } from "../../src/sim/bridge";
import { furnitureTest } from "../../src/sim/furniture";
import { bolts, controlBox, footedBase, paint, roundedBox } from "../../src/specimen/parts";

// G5 gave the machines rounded edges, feet, bolts and paint. Their outer
// size before G5 is in shapes-baseline.json: a machine may grow a little
// (bolts, control boxes) but never shrink, and no named part is lost.

const smartSpace = { maxX: 12, maxY: 10, maxZ: 6 };
const cases: [string, () => THREE.Group][] = [
  ["press", () => createPressMachine({ size: 10, height: 6 }).group],
  ["impact", () => createImpactMachine({ length: 20, depth: 3, height: 2, supportXs: [5, 15], strikerX: 10, lift: 2 }).group],
  ["hardness", () => createHardnessMachine({ size: 10, height: 6 }).group],
  ["scale", () => createScaleMachine({ size: 8 }).group],
  ["furnace", () => createFurnaceMachine({ size: 6 }).group],
  ["expansion", () => createExpansionMachine({ length: 20, width: 3 }).group],
  ["hotplate", () => createHotplateMachine({ width: 10, height: 8 }).group],
  ["multimeter", () => createMultimeterMachine({ length: 10, width: 2 }).group],
  ["testbed", () => createTestbedMachine({ size: 8 }).group],
  ["drop", () => createDropMachine({ length: 10, depth: 4, lift: 4 }).group],
  ["container", () => createContainerMachine({ size: [6, 4, 5] }).group],
  ["tensile", () => createTensileRig({ length: 8, width: 4, depth: 3, grip: 3 }).group],
  ["launcher", () => createLauncherRig({ size: 12, thickness: 2 }).group],
  ["helmet", () => createHelmetRig(helmetTest({ materialId: 1, liner: "none", thickness: 2, height: 1.5 }), 16).group],
  ["mech-lever", () => createMechanismRig(mechanismTest({ setup: 0, load: 20 })).group],
  ["mech-pulley", () => createMechanismRig(mechanismTest({ setup: 3, load: 20 })).group],
  ["mech-gears", () => createMechanismRig(mechanismTest({ setup: 6, load: 20 })).group],
  ["mech-belt", () => createMechanismRig(mechanismTest({ setup: 9, load: 20 })).group],
  ["mech-cam", () => createMechanismRig(mechanismTest({ setup: 10, load: 20 })).group],
  ...(["piezo", "shapeMemory", "photochromic", "mrFluid", "erFluid", "thermoelectric"] as const).map(
    (b): [string, () => THREE.Group] => [`smart-${b}`, () => createSmartRig(smartTest({ behaviour: b }) as Parameters<typeof createSmartRig>[0], smartSpace)!.group],
  ),
  ["bridge", () => createBridgeRig(bridgeTest({ materialId: 1, design: 0, load: 50 })).group],
  ["furniture", () => createFurnitureRig(furnitureTest({ materialId: 1, design: 0, thickness: 2, joint: 0, move: 0, load: 60 })).group],
];

const before = baseline as Record<string, { box: number[]; names: Record<string, number[]> }>;

describe("machine shapes", () => {
  it("covers every recorded machine", () => {
    expect(cases.map(([n]) => n).sort()).toEqual(Object.keys(before).sort());
  });

  for (const [name, make] of cases) {
    it(`${name} keeps its size within 5% and its named parts`, () => {
      const g = make();
      const b = new THREE.Box3().setFromObject(g);
      const now = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
      const was = before[name]!.box;
      for (let axis = 0; axis < 3; axis++) {
        const slack = 0.05 * (was[axis + 3]! - was[axis]!) + 1e-3;
        expect(now[axis]!).toBeLessThanOrEqual(was[axis]! + 1e-3);       // never shrinks
        expect(now[axis]!).toBeGreaterThanOrEqual(was[axis]! - slack);    // grows a little at most
        expect(now[axis + 3]!).toBeGreaterThanOrEqual(was[axis + 3]! - 1e-3);
        expect(now[axis + 3]!).toBeLessThanOrEqual(was[axis + 3]! + slack);
      }
      for (const part of Object.keys(before[name]!.names)) expect(g.getObjectByName(part)).toBeTruthy();
    });
  }
});

describe("parts", () => {
  const size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());

  it("shares one material per paint", () => {
    expect(paint("body")).toBe(paint("body"));
    expect(paint("body")).not.toBe(paint("frame"));
  });

  it("makes a rounded box exactly the size asked", () => {
    const s = size(roundedBox(3, 0.5, 2, "body"));
    expect(s.x).toBeCloseTo(3); expect(s.y).toBeCloseTo(0.5); expect(s.z).toBeCloseTo(2);
  });

  it("keeps a base's outer size when it stands on feet", () => {
    for (const h of [0.2, 3]) {
      const g = footedBase(6, h, 4, "body");
      const b = new THREE.Box3().setFromObject(g);
      expect(b.min.y).toBeCloseTo(-h / 2); expect(b.max.y).toBeCloseTo(h / 2);
      expect(b.max.x - b.min.x).toBeCloseTo(6); expect(b.max.z - b.min.z).toBeCloseTo(4);
      expect(g.children.length).toBe(h < 0.6 ? 1 : 5);
    }
  });

  it("puts four bolts on a face and a screen on the control box", () => {
    expect(bolts(4, 1).children.length).toBe(4);
    const c = controlBox(10);
    expect(c.group.children.some((m) => (m as THREE.Mesh).material === paint("screen"))).toBe(true);
  });

  it("gives every machine rounded edges and some body paint", () => {
    // Scenes and set-ups with no machine body: a tray, glass walls, a heater
    // in water, a lamp, a fluid tank.
    const bodyless = ["container", "testbed", "bridge", "furniture",
      "smart-shapeMemory", "smart-photochromic", "smart-mrFluid", "smart-erFluid"];
    for (const [name, make] of cases) {
      const g = make();
      let rounded = false, painted = false;
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.geometry.type !== "BoxGeometry" && m.geometry.type !== "CylinderGeometry") rounded = true;
        if (m.material === paint("body")) painted = true;
      });
      if (!["bridge", "furniture"].includes(name)) expect(rounded, name).toBe(true);
      if (!bodyless.includes(name)) expect(painted, name).toBe(true);
    }
  });
});
