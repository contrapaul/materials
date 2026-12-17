import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { drawEnvironment } from "../../src/render/environment";
import { createVoxels } from "../../src/render/voxels";
import { createRigView } from "../../src/specimen/index";
import { stillRig } from "../../src/specimen/still";
import { pressTest } from "../../src/sim/experiments";
import { MATERIALS, materialByName } from "../../src/sim/materials";
import { pickQuality, type QualityData } from "../../src/render/quality";
import renderJson from "../../data/render.json";

describe("drawEnvironment", () => {
  const e = renderJson.environment as unknown as Parameters<typeof drawEnvironment>[2];
  const px = drawEnvironment(128, 64, e);
  it("is grey everywhere, so it never tints a metal", () => {
    for (let i = 0; i < px.length; i += 4) {
      expect(px[i]).toBe(px[i + 1]);
      expect(px[i]).toBe(px[i + 2]);
    }
  });
  it("has the dark floor in the bottom row and bright panels above", () => {
    expect(px[0]).toBeCloseTo(e.floor, 5);
    expect(Math.max(...px)).toBe(e.panel);
  });
});

describe("finish values", () => {
  it("every material has one, in range, and only clear ones see through", () => {
    for (const m of MATERIALS) {
      expect(m.finish, m.name).toHaveLength(3);
      const [rough, metal, opacity] = m.finish;
      expect(rough).toBeGreaterThanOrEqual(0.15);
      expect(rough).toBeLessThanOrEqual(1);
      expect(metal, m.name).toBeLessThan(0.8); // a full metal goes nearly black
      expect(metal > 0.3, m.name).toBe(m.family === "metal" || ["nitinol", "bismuth telluride"].includes(m.name));
      expect(opacity).toBeGreaterThan(0.2);
    }
    expect(materialByName("glass").finish[2]).toBeLessThan(1);
    expect(materialByName("oak").finish[2]).toBe(1);
  });
});

describe("createVoxels", () => {
  it("turns see-through for one clear cube, and back on clear()", () => {
    const v = createVoxels(4);
    const mat = v.mesh.material as THREE.Material;
    v.setFinish(0, [0.5, 0, 1]);
    expect(mat.transparent).toBe(false);
    v.setFinish(1, [0.15, 0, 0.4]);
    expect(mat.transparent).toBe(true);
    expect(v.mesh.castShadow).toBe(false);
    v.clear();
    expect(mat.transparent).toBe(false);
    expect(v.mesh.castShadow).toBe(true);
    expect(v.mesh.children).toHaveLength(0);
    v.dispose();
  });
});

describe("stillRig", () => {
  it("keeps a block's outside faces only, where the live rig had them", () => {
    const n = 6;
    const exp = pressTest({ materialId: 1, size: [n, n, n] });
    const view = createRigView(exp);
    const live = new THREE.Box3().setFromObject(view.group);
    let machine = 0;
    view.group.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m === view.voxels) return;
      // Glowing parts (the control box screen) keep a mesh of their own.
      if ((m.material as THREE.MeshStandardMaterial).emissive.getHex() !== 0) return;
      machine += (m.geometry.index ?? m.geometry.getAttribute("position")).count / 3;
    });
    const still = stillRig(view, exp.lattice);
    view.dispose();
    const solid = still.children[0] as THREE.Mesh;
    expect(solid.geometry.index!.count / 3 - machine).toBe(6 * n * n * 2);
    const box = new THREE.Box3().setFromObject(still);
    expect(box.min.distanceTo(live.min)).toBeLessThan(1e-4);
    expect(box.max.distanceTo(live.max)).toBeLessThan(1e-4);
  });
  it("keeps a glass block see-through, as it is when the bench opens", () => {
    const exp = pressTest({ materialId: materialByName("glass").id, size: [4, 4, 4] });
    const still = stillRig(createRigView(exp), exp.lattice);
    const clear = still.children.filter((o) => {
      const fin = (o as THREE.Mesh).geometry.getAttribute("aFinish");
      return fin.getZ(0) < 1;
    }) as THREE.Mesh[];
    expect(clear).toHaveLength(1);
    expect(clear[0]!.geometry.index!.count / 3).toBe(6 * 4 * 4 * 2);
    expect((clear[0]!.material as THREE.Material).transparent).toBe(true);
    expect(clear[0]!.castShadow).toBe(false);
  });
  it("winds every face to look outward", () => {
    const exp = pressTest({ materialId: 1, size: [3, 3, 3] });
    const still = stillRig(createRigView(exp), exp.lattice);
    const g = (still.children[0] as THREE.Mesh).geometry;
    const p = g.getAttribute("position"), nm = g.getAttribute("normal"), ix = g.index!;
    const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as THREE.Vector3[];
    for (let i = 0; i < ix.count; i += 3) {
      a!.fromBufferAttribute(p, ix.getX(i)); b!.fromBufferAttribute(p, ix.getX(i + 1)); c!.fromBufferAttribute(p, ix.getX(i + 2));
      n!.fromBufferAttribute(nm, ix.getX(i));
      const face = b!.clone().sub(a!).cross(c!.clone().sub(a!));
      if (face.length() > 1e-12) expect(face.dot(n!)).toBeGreaterThan(0);
    }
  });
});

describe("pickQuality", () => {
  const data = renderJson as unknown as QualityData;
  it("goes by the address first, then by the device", () => {
    expect(pickQuality("?quality=low", data, true).name).toBe("low");
    expect(pickQuality("?quality=nonsense", data).name).toBe("high");
    expect(pickQuality("", data, true).name).toBe("medium");
  });
});
