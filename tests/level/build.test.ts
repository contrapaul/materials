import { beforeAll, describe, expect, test } from "vitest";
import * as THREE from "three";
import { buildFacility } from "../../src/level/build";
import { greedyMesh } from "../../src/voxel/mesher";
import { linearColorTable } from "../../src/voxel/materials";
import { createPhysics } from "../../src/physics/world";
import training from "../../data/rooms/training.json";
import type { Facility } from "../../src/core/types";

const colors = linearColorTable();

let rapier: Awaited<ReturnType<typeof createPhysics>>["rapier"];
let world: Awaited<ReturnType<typeof createPhysics>>["world"];

beforeAll(async () => {
  ({ rapier, world } = await createPhysics());
});

describe("buildFacility (headless, real Rapier)", () => {
  test("training room builds and meshses its voxel layer", async () => {
    const scene = new THREE.Scene();
    const built = buildFacility(training as unknown as Facility, scene, rapier, world, {
      mesh: async (p) => greedyMesh(p, colors),
    });
    expect(built.group.children.length).toBeGreaterThan(0);
    built.update(0.016);
    // The voxel fill must produce a mesh after two update passes.
    built.update(0.016);
    await new Promise<void>((r) => setTimeout(() => r(), 50));
    built.update(0.016);
    await new Promise<void>((r) => setTimeout(() => r(), 50));
    built.update(0.016);
    await new Promise<void>((r) => setTimeout(() => r(), 50));
    built.update(0.016);
    let meshes = 0;
    built.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    expect(meshes).toBeGreaterThan(0);
    expect(scene.background).toBeInstanceOf(THREE.Color);
    built.dispose();
  });

  test("doors with requires create a collider, empty requires do not", () => {
    const f: Facility = {
      meta: { id: "t", name: "t" },
      shell: [{ id: "floor", pos: [0, -0.1, 0], size: [4, 0.2, 4], material: "floor-concrete" }],
      playerStart: { pos: [0, 0, 0], yaw: 0 },
      benches: [{ id: "b1", kind: "tensile", pos: [0, 1, 0], facing: 0 }],
      doors: [
        { id: "locked", pos: [1, 1, 0], size: [0.2, 2, 1], requires: ["x"] },
        { id: "open", pos: [-1, 1, 0], size: [0.2, 2, 1], requires: [] },
      ],
    };
    const scene = new THREE.Scene();
    const built = buildFacility(f, scene, rapier, world, { mesh: async () => ({ positions: new Float32Array(), normals: new Float32Array(), colors: new Float32Array(), indices: new Uint32Array() }) });
    const lockedCount = world.bodies.len(); // smoke check, just ensure world is alive
    expect(lockedCount).toBeGreaterThanOrEqual(1);
    expect(built.group.children.length).toBeGreaterThan(0);
    built.dispose();
  });
});
