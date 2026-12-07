import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createRigView } from "../../src/specimen/index";
import { hotplateTest } from "../../src/sim/experiments";
import { STATE_STRIDE } from "../../src/sim/lattice";
import { materialById } from "../../src/sim/materials";
import rigs from "../../data/rigs.json";

// P11 step 3: a bar that melts on the hot plate should drop to the plate top
// (local y = 0) and spread outward, exactly like the furnace's puddle.
describe("hot plate puddle", () => {
  const copperId = materialById(3).id; // copper, melts at 1085 C

  it("drops melted bottom nodes to the plate top and spreads them", () => {
    const exp = hotplateTest({ materialId: copperId, length: 6, width: 3 });
    const L = exp.lattice;
    const melt = materialById(copperId).melt!;
    // Melt the bottom layer only (y === 0).
    for (let i = 0; i < L.n; i++) {
      if (L.cell[i * 3 + 1] === 0) L.state[i * STATE_STRIDE + 9] = melt + 50;
    }
    const view = createRigView(exp);
    view.update(1);
    const mesh = view.voxels as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let meltedBottom: number | null = null;
    let topY = -Infinity;
    for (let i = 0; i < L.n; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      if (L.cell[i * 3 + 1] === 0) {
        // Every bottom node melted: it sits at the plate top (local y = 0).
        expect(p.y).toBeCloseTo(0, 6);
        if (L.cell[i * 3] === 0 && meltedBottom === null) meltedBottom = p.x;
      } else {
        topY = Math.max(topY, p.y);
      }
    }
    // A node on the far edge (cell x = 0) spreads away from the section centre.
    const centreX = (3 - 1) / 2; // mean cell x of a width-3 bar is 1
    expect(meltedBottom).not.toBeNull();
    expect(meltedBottom).toBeCloseTo(centreX + (0 - centreX) * rigs.puddleSpread, 6);
    // An unmelted top node keeps its height above the plate.
    expect(topY).toBeGreaterThan(1);
    view.dispose();
  });
});
