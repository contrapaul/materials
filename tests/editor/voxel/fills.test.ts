import { describe, expect, test } from "vitest";
import type { VoxelLayer, Vec3 } from "../../../src/core/types";
import { addBox, removeBox, materialAt, merge, worldToVoxel, voxelToWorld, bucketFill, regionOf } from "../../../src/editor/voxel/fills";

function layer(fills: { min: Vec3; max: Vec3; material: string }[] = []): VoxelLayer {
  return { size: 0.1, origin: [0, 0, 0], fills: fills.map((f) => ({ min: [...f.min] as Vec3, max: [...f.max] as Vec3, material: f.material })) };
}

describe("addBox", () => {
  test("adds a fill and ignores an inverted one", () => {
    const l = layer();
    addBox(l, [0, 0, 0], [1, 1, 1], "a");
    addBox(l, [2, 0, 0], [1, 1, 1], "b");
    expect(l.fills).toHaveLength(1);
  });
});

describe("removeBox", () => {
  test("removes a fill completely", () => {
    const l = layer([{ min: [0, 0, 0], max: [1, 1, 1], material: "a" }]);
    removeBox(l, [0, 0, 0], [1, 1, 1]);
    expect(l.fills).toHaveLength(0);
  });

  test("splits a fill into at most six boxes", () => {
    const l = layer([{ min: [0, 0, 0], max: [5, 5, 5], material: "a" }]);
    removeBox(l, [2, 2, 2], [3, 3, 3]);
    for (const f of l.fills) {
      expect(f.material).toBe("a");
      expect(f.max[0] >= f.min[0] && f.max[1] >= f.min[1] && f.max[2] >= f.min[2]).toBe(true);
    }
    // The region removed is exactly the 2x2x2 hole.
    let count = 0;
    for (const f of l.fills) count += (f.max[0] - f.min[0] + 1) * (f.max[1] - f.min[1] + 1) * (f.max[2] - f.min[2] + 1);
    expect(count).toBe(6 * 6 * 6 - 8);
  });

  test("a corner cut yields at most six fills", () => {
    const l = layer([{ min: [0, 0, 0], max: [5, 5, 5], material: "a" }]);
    removeBox(l, [4, 4, 4], [5, 5, 5]);
    expect(l.fills.length).toBeLessThanOrEqual(6);
  });
});

describe("materialAt", () => {
  test("finds the containing fill", () => {
    const l = layer([{ min: [0, 0, 0], max: [1, 1, 1], material: "a" }, { min: [2, 0, 0], max: [3, 1, 1], material: "b" }]);
    expect(materialAt(l, 0, 0, 0)).toBe("a");
    expect(materialAt(l, 2, 1, 1)).toBe("b");
    expect(materialAt(l, 1, 2, 0)).toBeNull();
  });
});

describe("merge", () => {
  test("joins a row of single voxels into one fill", () => {
    const l = layer();
    for (let x = 0; x < 4; x++) addBox(l, [x, 0, 0], [x, 0, 0], "a");
    merge(l);
    expect(l.fills).toHaveLength(1);
    expect(l.fills[0]!.min).toEqual([0, 0, 0]);
    expect(l.fills[0]!.max).toEqual([3, 0, 0]);
  });

  test("does not merge different materials", () => {
    const l = layer([{ min: [0, 0, 0], max: [0, 0, 0], material: "a" }, { min: [1, 0, 0], max: [1, 0, 0], material: "b" }]);
    merge(l);
    expect(l.fills).toHaveLength(2);
  });

  test("does not merge partial faces", () => {
    const l = layer([{ min: [0, 0, 0], max: [0, 2, 1], material: "a" }, { min: [1, 1, 0], max: [1, 2, 1], material: "a" }]);
    merge(l);
    expect(l.fills).toHaveLength(2);
  });
});

describe("worldToVoxel / voxelToWorld", () => {
  test("round trips", () => {
    const l = layer();
    l.origin = [5.2, 0, -4.5];
    expect(worldToVoxel(l, [5.2, 0.05, -4.5])).toEqual([0, 0, 0]);
    expect(worldToVoxel(l, [5.29, 0.01, -4.29])).toEqual([0, 0, 2]);
    expect(voxelToWorld(l, [1, 2, 3])).toEqual([5.3, 0.2, -4.2]);
  });
});

describe("bucketFill", () => {
  test("replaces a connected region only", () => {
    const l = layer([
      { min: [0, 0, 0], max: [1, 0, 0], material: "a" },
      { min: [2, 0, 0], max: [2, 0, 0], material: "a" },
      { min: [5, 0, 0], max: [5, 0, 0], material: "a" },
      { min: [8, 0, 0], max: [8, 0, 0], material: "b" },
    ]);
    expect(regionOf(l, [0, 0, 0])).toHaveLength(2);
    expect(bucketFill(l, [0, 0, 0], "c")).toBe(true);
    expect(materialAt(l, 0, 0, 0)).toBe("c");
    expect(materialAt(l, 2, 0, 0)).toBe("c");
    expect(materialAt(l, 5, 0, 0)).toBe("a");
    expect(materialAt(l, 8, 0, 0)).toBe("b");
  });

  test("returns false when the region is already that material or empty", () => {
    const l = layer([{ min: [0, 0, 0], max: [0, 0, 0], material: "a" }]);
    expect(bucketFill(l, [0, 0, 0], "a")).toBe(false);
    expect(bucketFill(l, [9, 9, 9], "a")).toBe(false);
  });
});

describe("worldToVoxel rounding", () => {
  test("a point on a voxel boundary lands in the voxel it starts", () => {
    const layer: VoxelLayer = { size: 0.1, origin: [5.2, 0, -4.5], fills: [] };
    expect(worldToVoxel(layer, [-4.9, 0.05, 0])[0]).toBe(-101);
    expect(worldToVoxel(layer, [-5, 0.05, 0])[0]).toBe(-102);
  });
});
