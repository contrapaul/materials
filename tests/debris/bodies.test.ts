import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { createDebris, type DebrisPiece } from "../../src/debris/index";
import { DEBRIS } from "../../src/debris/tuning";

// Rapier cannot step here, and reading a body back needs the wasm heap that
// this vitest setup does not give it (see src/debris/index.ts on the
// compound fallback). The tests that need to see where a body is stub those
// two reads; the numbers themselves are checked in pieces.test.ts.

const SCALE = 0.004;

function toWorld(): THREE.Matrix4 {
  // The rig view's model matrix: 1 lattice unit = SCALE metres, the model
  // on the bench at (0.2, 0.92, -0.1), turned a quarter turn about y.
  return new THREE.Matrix4().compose(
    new THREE.Vector3(0.2, 0.92, -0.1),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
    new THREE.Vector3(SCALE, SCALE, SCALE),
  );
}

const benchTop = {
  centre: [0.2, 0.91, -0.1] as [number, number, number],
  size: [1, 0.02, 1] as [number, number, number],
  rotY: Math.PI / 2,
};

function piece(
  cells: [number, number, number][],
  mass = 0.02,
  velocity: [number, number, number] = [0, 0, 0],
  spin: [number, number, number] = [0, 0, 0],
): DebrisPiece {
  return { positions: cells, colours: cells.map(() => [0.6, 0.4, 0.2]), mass, velocity, spin };
}

const row = (n: number, x0 = 0): [number, number, number][] =>
  Array.from({ length: n }, (_, i) => [x0 + i, 0, 0] as [number, number, number]);

async function makeDebris() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new THREE.Scene();
  const d = createDebris(world, RAPIER, scene, benchTop);
  return { world, scene, d };
}

const restore: (() => void)[] = [];
afterEach(() => {
  for (const f of restore.splice(0)) f();
  DEBRIS.settleMs = 2000;
});

/** Pretend the bodies are at a known place, awake or asleep. */
function stubBodies(at: [number, number, number], sleeping = false) {
  const proto = RAPIER.RigidBody.prototype as unknown as Record<string, unknown>;
  const old = { translation: proto["translation"], rotation: proto["rotation"], isSleeping: proto["isSleeping"] };
  proto["translation"] = () => ({ x: at[0], y: at[1], z: at[2] });
  proto["rotation"] = () => ({ x: 0, y: 0, z: 0, w: 1 });
  proto["isSleeping"] = () => sleeping;
  restore.push(() => Object.assign(proto, old));
}

const meshes = (scene: THREE.Scene) => {
  const group = scene.children[0] as THREE.Group;
  return {
    voxels: group.children[0] as THREE.InstancedMesh,
    dust: group.children[1] as THREE.InstancedMesh,
  };
};

describe("createDebris", () => {
  it("adds a fixed collider for the bench top and takes it away on dispose", async () => {
    const { world, scene, d } = await makeDebris();
    expect(world.bodies.len()).toBe(1);
    expect(world.colliders.len()).toBe(1);
    expect(scene.children.length).toBe(1);
    d.dispose();
    expect(world.bodies.len()).toBe(0);
    expect(scene.children.length).toBe(0);
  });

  it("makes one body per piece, weighing what the piece says", async () => {
    const { world, d } = await makeDebris();
    d.release([piece(row(5)), piece(row(3, 10))], toWorld());
    expect(world.bodies.len()).toBe(3); // bench top + two pieces
    const masses: number[] = [];
    world.forEachRigidBody((b) => { if (b.bodyType() === RAPIER.RigidBodyType.Dynamic) masses.push(b.mass()); });
    expect(masses).toHaveLength(2);
    expect(masses[0]).toBeCloseTo(0.02, 6);
    expect(masses[1]).toBeCloseTo(0.02, 6);
    // Five and three boxes: one collider per voxel.
    let colliders = 0;
    world.forEachCollider((c) => { if (c.parent()?.bodyType() === RAPIER.RigidBodyType.Dynamic) colliders++; });
    expect(colliders).toBe(8);
    d.dispose();
  });

  it("gives a large piece one box instead of thousands", async () => {
    const { world, d } = await makeDebris();
    d.release([piece(row(200))], toWorld());
    let colliders = 0;
    world.forEachCollider((c) => { if (c.parent()?.bodyType() === RAPIER.RigidBodyType.Dynamic) colliders++; });
    expect(colliders).toBe(1);
    d.dispose();
  });

  it("draws every voxel of every piece, following its body", async () => {
    const { scene, d } = await makeDebris();
    stubBodies([0.2, 0.92, -0.1]);
    d.release([piece(row(5)), piece(row(4, 10))], toWorld());
    d.update();
    const { voxels } = meshes(scene);
    expect(voxels.count).toBe(9);
    const a = voxels.instanceMatrix.array as Float32Array;
    // Instance 0 and 1 are a voxel apart along the piece's own x axis (16
    // floats per instance, the translation at 12..14).
    expect(a[16 + 12] - a[12]).toBeCloseTo(SCALE, 6);
    expect(a[16 + 13] - a[13]).toBeCloseTo(0, 9);
    // The voxel is drawn a full voxel wide.
    expect(a[0]).toBeCloseTo(SCALE, 9);
    d.dispose();
  });

  it("caps the voxels and the pieces: the rest become dust", async () => {
    const { world, scene, d } = await makeDebris();
    stubBodies([0.2, 0.92, -0.1]);
    const many = Array.from({ length: 100 }, (_, i) => piece(row(60, i * 61)));
    d.release(many, toWorld());
    expect(world.bodies.len()).toBeLessThanOrEqual(DEBRIS.maxPieces + 1);
    d.update();
    const { voxels, dust } = meshes(scene);
    // The 64 largest pieces as bodies, the rest as dust.
    expect(voxels.count).toBe(64 * 60);
    expect(voxels.count).toBeLessThanOrEqual(DEBRIS.maxVoxels);
    expect(dust.count).toBeGreaterThan(0);
    d.dispose();
  });

  it("freezes a body that has been asleep past the settle time", async () => {
    const { world, d } = await makeDebris();
    stubBodies([0.2, 0.92, -0.1], true);
    DEBRIS.settleMs = -1; // asleep at once: no way to advance the clock here
    d.release([piece(row(3))], toWorld());
    d.update(); // notices it is asleep
    d.update(); // freezes it
    let types: number[] = [];
    world.forEachRigidBody((b) => { if (b.bodyType() !== RAPIER.RigidBodyType.Fixed) types.push(b.bodyType()); });
    expect(types).toEqual([RAPIER.RigidBodyType.KinematicPositionBased]);
    d.dispose();
  });

  it("clear removes the bodies and the drawings", async () => {
    const { world, scene, d } = await makeDebris();
    stubBodies([0.2, 0.92, -0.1]);
    d.release([piece(row(5)), piece(row(600, 10))], toWorld());
    d.update();
    d.clear();
    expect(world.bodies.len()).toBe(1);
    const { voxels, dust } = meshes(scene);
    expect(voxels.count).toBe(0);
    expect(dust.count).toBe(0);
    d.dispose();
  });

  it("keeps the pieces out of the player's way (debris collision groups)", async () => {
    const { world, d } = await makeDebris();
    d.release([piece(row(3))], toWorld());
    let groups: number | null = null;
    world.forEachCollider((c) => { if (c.parent()?.bodyType() === RAPIER.RigidBodyType.Dynamic) groups = c.collisionGroups(); });
    expect(groups).not.toBeNull();
    expect(((groups! >>> 16) & 0xffff) & (1 << 2)).toBe(1 << 2); // a debris member
    expect(groups! & 0xffff).toBe(1 | (1 << 2)); // hits the world and other debris
    d.dispose();
  });
});
