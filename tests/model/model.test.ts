import { beforeAll, describe, expect, test } from "vitest";
import objText from "../../public/models/sample-building.obj?raw";
import * as THREE from "three";
import { modelFormat, modelReady, modelTriangles, placeModel, registerModel } from "../../src/model/index";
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
