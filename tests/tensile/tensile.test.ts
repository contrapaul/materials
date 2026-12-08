import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createTensileRig } from "../../src/specimen/tensile";

// Inner face of a jaw box along x: the face nearer the specimen centre.
function innerFaceX(mesh: THREE.Mesh, side: "left" | "right"): number {
  const w = (mesh.geometry as THREE.BoxGeometry).parameters.width as number;
  return side === "left" ? mesh.position.x + w / 2 : mesh.position.x - w / 2;
}

// A dog-bone (square section, grip ends) and a layup plate (wide, thin).
const dogBone = { length: 24, width: 5, depth: 5, grip: 3 };
const layup = { length: 24, width: 8, depth: 4, grip: 3 };

describe("tensile rig", () => {
  it.each([["dog-bone", dogBone], ["layup plate", layup]] as const)(
    "%s: the jaws' inner faces touch the specimen's sides", (_name, opts) => {
      const rig = createTensileRig(opts);
      const left = rig.cx - rig.width / 2;
      const right = rig.cx + rig.width / 2;
      for (const [jaw, face] of [
        [rig.topJawL, left], [rig.topJawR, right],
        [rig.bottomJawL, left], [rig.bottomJawR, right],
      ] as const) {
        const side = face === left ? "left" : "right";
        expect(Math.abs(innerFaceX(jaw, side) - face)).toBeLessThan(0.1);
      }
      rig.dispose();
    },
  );

  it("moves the top grip and crosshead with topY; the bottom grip does not move", () => {
    const rig = createTensileRig(dogBone);
    const bottomY = (dogBone.grip - 1) / 2;
    const topY0 = dogBone.length + dogBone.grip + bottomY;
    rig.update(topY0, bottomY);
    const t0 = rig.topGrip.position.y;
    const c0 = rig.crosshead.position.y;
    const b0 = rig.bottomGrip.position.y;
    rig.update(topY0 + 2, bottomY);
    expect(rig.topGrip.position.y).toBeCloseTo(t0 + 2, 5);
    expect(rig.crosshead.position.y).toBeCloseTo(c0 + 2, 5);
    expect(rig.bottomGrip.position.y).toBeCloseTo(b0, 5);
    // The crosshead still rides gripOff above the top grip.
    expect(rig.crosshead.position.y - rig.topGrip.position.y)
      .toBeCloseTo(c0 - t0, 5);
    rig.dispose();
  });

  it.each([["dog-bone", dogBone], ["layup plate", layup]] as const)(
    "%s: the whole rig stays within 2.2 specimen lengths tall", (_name, opts) => {
      const rig = createTensileRig(opts);
      expect(rig.rigHeight).toBeLessThanOrEqual(2.2 * (opts.length + 2 * opts.grip));
      rig.dispose();
    },
  );

  it("is a non-degenerate stack: crosshead above top grip above bottom grip above the base", () => {
    const rig = createTensileRig(dogBone);
    rig.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.group);
    expect(box.max.x).toBeGreaterThan(box.min.x);
    expect(box.max.y).toBeGreaterThan(box.min.y);
    expect(box.max.z).toBeGreaterThan(box.min.z);
    const cy = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()).y;
    expect(cy(rig.crosshead)).toBeGreaterThan(cy(rig.topGrip));
    expect(cy(rig.topGrip)).toBeGreaterThan(cy(rig.bottomGrip));
    expect(box.min.y).toBeCloseTo(0, 5); // base sits on the bench
    rig.dispose();
  });

  it("keeps the extensometer on the gauge, between the grips", () => {
    const rig = createTensileRig(dogBone);
    const bottomY = (dogBone.grip - 1) / 2;
    for (const stretch of [0, 3]) {
      rig.update(dogBone.length + dogBone.grip + bottomY + stretch, bottomY);
      const y = rig.extensometer.position.y;
      expect(y).toBeGreaterThan(rig.bottomGrip.position.y);
      expect(y).toBeLessThan(rig.topGrip.position.y);
    }
    rig.dispose();
  });

  it("leaves room for the crosshead to travel to 50% strain", () => {
    const rig = createTensileRig(dogBone);
    const bottomY = (dogBone.grip - 1) / 2;
    rig.update(dogBone.length * 1.5 + dogBone.grip + bottomY, bottomY);
    const box = new THREE.Box3().setFromObject(rig.crosshead);
    expect(box.max.y).toBeLessThan(rig.rigHeight - 1.2); // under the fixed top crosshead
    rig.dispose();
  });
});
