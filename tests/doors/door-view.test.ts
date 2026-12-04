import { describe, expect, test } from "vitest";
import * as THREE from "three";
import { createDoorView } from "../../src/doors/index";
import type { FacilityDoor } from "../../src/core/types";

function door(size: [number, number, number]): FacilityDoor {
  return { id: "door-1", pos: [0, size[1] / 2, 0], size, requires: [] };
}

function findPivot(view: ReturnType<typeof createDoorView>): THREE.Group | null {
  let found: THREE.Group | null = null;
  view.object.traverse((o) => {
    if ((o.userData as { doorPivot?: boolean }).doorPivot) found = o as THREE.Group;
  });
  return found;
}

describe("createDoorView", () => {
  test("a closed door does not animate and its panel fits the size", () => {
    const d = door([1.0, 2.1, 0.35]);
    const view = createDoorView(d);
    expect(view.object.position.y).toBeCloseTo(1.05);
    const size = new THREE.Box3().setFromObject(view.object).getSize(new THREE.Vector3());
    expect(size.x).toBeLessThanOrEqual(1.0 + 1e-6);
    expect(size.y).toBeLessThanOrEqual(2.1 + 1e-6);
    expect(size.z).toBeLessThanOrEqual(0.35 + 1e-6);
    expect(view.update(0.1)).toBe(false);
    view.dispose();
  });

  test("open runs about 0.8 s and update stays true until done", () => {
    const d = door([1.0, 2.1, 0.35]);
    const view = createDoorView(d);
    view.open();
    let trueCount = 0;
    let last = true;
    for (let i = 0; i < 200 && last; i++) {
      last = view.update(0.05);
      if (last) trueCount++;
    }
    expect(trueCount).toBeGreaterThan(0);
    expect(trueCount * 0.05).toBeGreaterThan(0.7);
    expect(trueCount * 0.05).toBeLessThanOrEqual(0.8);
    expect(view.update(0.05)).toBe(false);
    view.dispose();
  });

  test("a thick thin direction slides the panel sideways", () => {
    const d = door([1.0, 2.1, 0.35]);
    const view = createDoorView(d);
    const pivot = findPivot(view)!;
    const panel = pivot.children[0];
    const startX = panel.position.x;
    view.open();
    // Run past the end.
    for (let i = 0; i < 40; i++) view.update(0.05);
    expect(panel.position.x).toBeGreaterThan(startX + 0.5);
    expect(pivot.rotation.y).toBeLessThan(0.1);
    view.dispose();
  });

  test("a thin thin direction swings the panel on the hinge", () => {
    const d = door([1.0, 2.1, 0.2]);
    const view = createDoorView(d);
    const pivot = findPivot(view)!;
    view.open();
    for (let i = 0; i < 40; i++) view.update(0.05);
    expect(pivot.rotation.y).toBeCloseTo(Math.PI / 2, 1);
    view.dispose();
  });
});
