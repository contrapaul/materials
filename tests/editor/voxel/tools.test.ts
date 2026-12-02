import { describe, expect, test } from "vitest";
import { newFacility } from "../../../src/editor/doc";
import { ensureLayer } from "../../../src/editor/voxel/index";

describe("ensureLayer", () => {
  test("creates a layer at the floor corner", () => {
    const f = newFacility("t");
    const layer = ensureLayer(f);
    expect(layer.size).toBe(0.1);
    const floor = f.shell.find((s) => s.id === "floor")!;
    expect(layer.origin).toEqual([floor.pos[0] - floor.size[0] / 2, floor.pos[1] + floor.size[1] / 2, floor.pos[2] - floor.size[2] / 2]);
    expect(f.voxels).toBe(layer);
  });

  test("reuses an existing layer", () => {
    const f = newFacility("t");
    const existing = { size: 0.2, origin: [1, 2, 3] as [number, number, number], fills: [] };
    f.voxels = existing;
    expect(ensureLayer(f)).toBe(existing);
  });
});

describe("paint tool", () => {
  test("painting the same voxel twice leaves one fill", async () => {
    const THREE = await import("three");
    const { FacilityDoc } = await import("../../../src/editor/doc");
    const { voxelTools } = await import("../../../src/editor/voxel/index");
    const doc = new FacilityDoc(newFacility("t"));
    const editor = { doc, get facility() { return doc.facility; }, select() {} } as never;
    const paint = voxelTools().find((t) => t.id === "voxel-paint")!;
    const hit = { point: new THREE.Vector3(0.05, 0, 0.05), normal: new THREE.Vector3(0, 1, 0), entry: null, button: 0, shift: false };
    paint.onPick(hit, editor);
    paint.onPick(hit, editor);
    expect(doc.facility.voxels!.fills).toHaveLength(1);
  });
});
