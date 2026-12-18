import { describe, expect, it } from "vitest";
import * as THREE from "three";
import training from "../../data/rooms/training.json";
import { isSurface } from "../../src/render/surfaces";
import type { Facility, Prim } from "../../src/core/types";

// G6 room dressing: the "dress-" prims in the training room. They are look
// only, so they must never stand where a student walks or works.

const room = training as unknown as Facility;
const dress = (room.prims ?? []).filter((p) => p.id.startsWith("dress-"));
const DEG = Math.PI / 180;

/** World-space bounds of a prim, rotation included. */
function bounds(p: Prim): THREE.Box3 {
  const geo = p.shape === "cylinder"
    ? new THREE.CylinderGeometry(p.size[0] / 2, p.size[0] / 2, p.size[1], 12)
    : new THREE.BoxGeometry(...p.size);
  const r = p.rot ?? [0, 0, 0];
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...p.pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, "XYZ")),
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(m);
  geo.computeBoundingBox();
  return geo.boundingBox!;
}

/** Below head height and above the floor markings: could be walked into. */
function inTheWay(b: THREE.Box3) {
  return b.min.y < 2.0 && b.max.y > 0.01;
}

/** The floor area around each bench top, 0.6 m out on every side. */
const benchZones = (room.prims ?? [])
  .filter((p) => /^bench-.*-top$/.test(p.id))
  .map((p) => bounds(p).expandByVector(new THREE.Vector3(0.6, 0, 0.6)));

const doorZones = (room.doors ?? []).map((d) =>
  new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...d.pos), new THREE.Vector3(...d.size))
    .expandByVector(new THREE.Vector3(0.6, 0, 0.6)));

/** Flat on a wall face (a sign, a stripe on a door frame): it sticks out
 *  no more than 7 cm, so nobody walks into it. */
function flatOnWall(b: THREE.Box3) {
  const onX = b.max.x - b.min.x <= 0.07 && (b.min.x <= -6.99 || b.max.x >= 6.99);
  const onZ = b.max.z - b.min.z <= 0.07 && (b.min.z <= -4.99 || b.max.z >= 4.99);
  return onX || onZ;
}

function overlapsXZ(a: THREE.Box3, b: THREE.Box3) {
  return a.min.x < b.max.x && a.max.x > b.min.x && a.min.z < b.max.z && a.max.z > b.min.z;
}

describe("training room dressing (G6)", () => {
  it("has some, within a hard cap", () => {
    expect(dress.length).toBeGreaterThan(10);
    expect(dress.length).toBeLessThanOrEqual(60);
  });

  it("is look only, with known surfaces", () => {
    for (const p of dress) {
      expect(p.behaviour, p.id).toBe("decor");
      if (p.surface) expect(isSurface(p.surface), p.id).toBe(true);
    }
  });

  it("stays inside the room", () => {
    for (const p of dress) {
      const b = bounds(p);
      expect(b.min.x, p.id).toBeGreaterThanOrEqual(-7.001);
      expect(b.max.x, p.id).toBeLessThanOrEqual(7.001);
      expect(b.min.z, p.id).toBeGreaterThanOrEqual(-5.001);
      expect(b.max.z, p.id).toBeLessThanOrEqual(5.001);
      expect(b.min.y, p.id).toBeGreaterThanOrEqual(-0.001);
      expect(b.max.y, p.id).toBeLessThanOrEqual(3.401);
    }
  });

  it("keeps every bench and the door clear below head height", () => {
    for (const p of dress) {
      const b = bounds(p);
      if (!inTheWay(b) || flatOnWall(b)) continue;
      for (const z of [...benchZones, ...doorZones]) expect(overlapsXZ(b, z), p.id).toBe(false);
    }
  });

  it("puts anything below head height against a wall", () => {
    for (const p of dress) {
      const b = bounds(p);
      if (!inTheWay(b)) continue;
      const nearWall = b.min.x < -6.6 || b.max.x > 6.6 || b.min.z < -4.6 || b.max.z > 4.6;
      expect(nearWall, p.id).toBe(true);
    }
  });

  it("shows a lit fitting at every ceiling spot", () => {
    const panels = dress.filter((p) => p.surface === "light-panel");
    for (const l of (room.lights ?? []).filter((l) => l.kind === "spot")) {
      const near = panels.some((p) => Math.hypot(p.pos[0] - l.pos[0], p.pos[2] - l.pos[2]) < 0.3);
      expect(near, l.id).toBe(true);
    }
  });
});
