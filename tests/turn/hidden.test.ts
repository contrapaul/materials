import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createRigView } from "../../src/specimen/index";
import { pressTest } from "../../src/sim/experiments";

// P11 step 4: hidden (handed to debris) nodes are not drawn, and the voxels
// object is exposed, both kept working through the turn rewrite.
describe("hidden and voxels", () => {
  it("hides a node (zero scale) and exposes the voxels mesh", () => {
    const exp = pressTest({ materialId: 6, size: [4, 5, 4] });
    const view = createRigView(exp);
    expect(view.voxels).toBeInstanceOf(THREE.InstancedMesh);
    const mesh = view.voxels as THREE.InstancedMesh;

    // Pick a node and hide it, leave a neighbour visible.
    const hiddenIdx = 20;
    const shownIdx = 21;
    view.hidden[hiddenIdx] = 1;
    view.hidden[shownIdx] = 0;
    view.update(1);

    const m = new THREE.Matrix4();
    mesh.getMatrixAt(hiddenIdx, m);
    // compose(_p, _q, _s) with _s = (0,0,0) zeroes the three rotation columns.
    expect(m.elements[0]).toBe(0);
    expect(m.elements[5]).toBe(0);
    expect(m.elements[10]).toBe(0);

    mesh.getMatrixAt(shownIdx, m);
    expect(m.elements[0]).not.toBe(0);

    view.dispose();
  });
});
