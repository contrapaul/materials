import { beforeAll, describe, expect, test } from "vitest";
import objText from "../../public/models/sample-building.obj?raw";
import * as THREE from "three";
import {
  MODEL_MAX_TRIANGLES,
  assertTriangleLimit,
  modelFormat,
  modelReady,
  modelTriangles,
  parseModel,
  placeModel,
  registerModel,
  suggestScale,
  triangleCount,
} from "../../src/model/index";
import { buildFacility } from "../../src/level/build";
import { validateFacility } from "../../src/level/validate";
import { readRoomFile } from "../../src/editor/files/file";
import { createPhysics } from "../../src/physics/world";
import roomJson from "../../data/rooms/building-test.json";
import type { Facility, FacilityModel } from "../../src/core/types";

// P9: a building made in CAD, loaded, placed in metres with Y up, and solid.

const room = roomJson as unknown as Facility;
const FILE = "models/sample-building.obj";
const bytes = () => new TextEncoder().encode(objText).buffer as ArrayBuffer;
const def: FacilityModel = { id: "building", file: FILE, pos: [0, 0, 0], scale: 0.001, upAxis: "z" };

function textBytes(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer as ArrayBuffer;
}

let rapier: Awaited<ReturnType<typeof createPhysics>>["rapier"];
let world: Awaited<ReturnType<typeof createPhysics>>["world"];
beforeAll(async () => {
  ({ rapier, world } = await createPhysics());
  await registerModel(FILE, bytes());
});

describe("models", () => {
  test("format from the extension", () => {
    expect(modelFormat("models/a.OBJ")).toBe("obj");
    expect(modelFormat("models/a.3mf")).toBe("3mf");
    expect(modelFormat("models/a.step")).toBeNull();
  });

  test("millimetres and Z up become metres and Y up", () => {
    const box = new THREE.Box3().setFromObject(placeModel(modelReady(FILE)!, def));
    expect(box.min.toArray().map((v) => +v.toFixed(3))).toEqual([-8, -0.2, -5]);
    expect(box.max.toArray().map((v) => +v.toFixed(3))).toEqual([8, 3.2, 5]);
  });

  test("turn and move", () => {
    const box = new THREE.Box3().setFromObject(placeModel(modelReady(FILE)!, { ...def, rotY: 90, pos: [10, 0, 0] }));
    expect(+box.min.x.toFixed(3)).toBe(5);
    expect(+box.max.z.toFixed(3)).toBe(8);
  });

  test("triangles for the collider are in world metres", () => {
    const { vertices, indices } = modelTriangles(placeModel(modelReady(FILE)!, def));
    expect(indices.length).toBe(10 * 12 * 3); // ten boxes
    expect(Math.max(...vertices)).toBeCloseTo(8, 3);
  });

  test("the test room is valid, and a room may be models with no shell", () => {
    expect(validateFacility(room)).toEqual([]);
    expect(readRoomFile(JSON.stringify(room)).errors).toEqual([]);
  });

  // Rapier cannot step or cast rays headless here (its wasm half loads), so
  // walking into the walls is checked in the browser; this checks the
  // collider is made, and not made when collide is false.
  test("a solid model gets one trimesh collider, collide false gets none", () => {
    const count = (f: Facility) => {
      const before = world.colliders.len();
      const built = buildFacility(f, new THREE.Scene(), rapier, world);
      const n = world.colliders.len() - before;
      built.dispose();
      return n;
    };
    const solid = count(room);
    const drawn = count({ ...room, models: [{ ...def, collide: false }] });
    expect(solid - drawn).toBe(1);
  });
});

describe("materials and merging", () => {
  const BOX_OBJ = [
    "o a",
    "v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0",
    "v 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1",
    "f 1 3 2\nf 1 2 4",
    "f 5 6 7\nf 5 7 8",
  ].join("\n");

  test("the sample building merges into a few meshes and keeps its bounds", () => {
    const root = modelReady(FILE)!;
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBeGreaterThan(0);
    expect(meshes.length).toBeLessThanOrEqual(10);
    const box = new THREE.Box3().setFromObject(placeModel(root, def));
    expect(box.max.x - box.min.x).toBeCloseTo(16, 1);
  });

  test("a small OBJ with an MTL keeps its colour", async () => {
    const mtl = "newmtl red\nKd 0.8 0.1 0.1\n";
    const obj = "v 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl red\nf 1 2 3\n";
    const root = await parseModel("models/tri.obj", textBytes(obj), mtl);
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBe(1);
    const mat = meshes[0].material as THREE.MeshStandardMaterial;
    expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(mat.color.r).toBeGreaterThan(0.5);
    expect(mat.color.g).toBeLessThan(0.3);
    expect(mat.color.b).toBeLessThan(0.3);
    expect(mat.opacity).toBe(1);
  });

  test("a mesh with no material gets a light grey", async () => {
    const root = await parseModel("models/plain.obj", textBytes(BOX_OBJ));
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBe(1);
    const mat = meshes[0].material as THREE.MeshStandardMaterial;
    expect(mat.color.getHex()).toBe(0xb8b8b8);
  });

  test("two meshes sharing a material merge into one", async () => {
    const obj = "o a\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n\no b\nv 2 0 0\nv 3 0 0\nv 2 1 0\nf 4 5 6\n";
    const root = await parseModel("models/two.obj", textBytes(obj));
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBe(1);
    expect(meshes[0].geometry.getAttribute("position").count / 3).toBe(2);
    const box = new THREE.Box3().setFromObject(root);
    expect(box.max.x).toBeCloseTo(3, 3);
    expect(box.min.x).toBeCloseTo(0, 3);
  });
});

describe("triangle limit", () => {
  test("an object over the limit fails with a plain reason", () => {
    expect(() => assertTriangleLimit(MODEL_MAX_TRIANGLES + 1, "big.obj")).toThrow(
      new RegExp(`big\\.obj: ${MODEL_MAX_TRIANGLES + 1} triangles`),
    );
    expect(() => assertTriangleLimit(MODEL_MAX_TRIANGLES, "big.obj")).not.toThrow();
  });

  test("small files pass", async () => {
    const obj = "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n";
    const root = await parseModel("models/small.obj", textBytes(obj));
    expect(triangleCount(root)).toBe(1);
  });
});

describe("suggestScale", () => {
  function boxObj(size: number) {
    return [
      `v 0 0 0`, `v ${size} 0 0`, `v ${size} ${size} 0`, `v 0 ${size} 0`,
      `v 0 0 ${size}`, `v ${size} 0 ${size}`, `v ${size} ${size} ${size}`, `v 0 ${size} ${size}`,
      "f 1 2 4\nf 1 4 5\nf 1 2 6\nf 1 6 5\nf 2 3 7\nf 2 7 6\nf 3 4 8\nf 3 8 7\nf 4 1 5\nf 4 5 8\nf 5 6 7\nf 5 7 8",
    ].join("\n");
  }

  async function boxModel(size: number) {
    return await parseModel("models/box.obj", textBytes(boxObj(size)));
  }

  test("a model already 2 to 200 m across returns null", async () => {
    const src = await boxModel(100);
    expect(suggestScale(src, { id: "m", file: "box.obj", pos: [0, 0, 0], scale: 1 })).toBeNull();
  });

  test("a large millimetre model suggests 0.001", async () => {
    const src = await boxModel(20000);
    expect(suggestScale(src, { id: "m", file: "box.obj", pos: [0, 0, 0], scale: 1 })).toBe(0.001);
  });

  test("a large centimetre-ish model suggests 0.01", async () => {
    const src = await boxModel(1000);
    expect(suggestScale(src, { id: "m", file: "box.obj", pos: [0, 0, 0], scale: 1 })).toBe(0.01);
  });

  test("a correctly scaled model returns null", async () => {
    const src = await boxModel(20000);
    expect(suggestScale(src, { id: "m", file: "box.obj", pos: [0, 0, 0], scale: 0.001 })).toBeNull();
  });
});

describe("STL", () => {
  test("an ASCII STL loads", async () => {
    const ascii = "solid tri\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 1 0 0\n   vertex 0 1 0\n  endloop\n endfacet\nendsolid tri\n";
    const root = await parseModel("models/tri.stl", textBytes(ascii));
    expect(triangleCount(root)).toBe(1);
  });

  test("a binary STL loads", async () => {
    const head = new ArrayBuffer(80);
    const countBuf = new ArrayBuffer(4);
    new DataView(countBuf).setUint32(0, 1, true);
    const tri = new ArrayBuffer(50);
    const triView = new DataView(tri);
    triView.setFloat32(0, 0, true); triView.setFloat32(4, 0, true); triView.setFloat32(8, 1, true);
    triView.setFloat32(12, 0, true); triView.setFloat32(16, 0, true); triView.setFloat32(20, 0, true);
    triView.setFloat32(24, 1, true); triView.setFloat32(28, 0, true); triView.setFloat32(32, 0, true);
    triView.setFloat32(36, 0, true); triView.setFloat32(40, 1, true); triView.setFloat32(44, 0, true);
    triView.setUint16(48, 0, true);
    const merged = new Uint8Array(80 + 4 + 50);
    merged.set(new Uint8Array(head), 0);
    merged.set(new Uint8Array(countBuf), 80);
    merged.set(new Uint8Array(tri), 84);
    const root = await parseModel("models/tri-bin.stl", merged.buffer as ArrayBuffer);
    expect(triangleCount(root)).toBe(1);
  });
});
