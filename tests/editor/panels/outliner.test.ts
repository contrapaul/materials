import { describe, it, expect } from "vitest";
import { groupOutliner } from "../../../src/editor/panels/outliner";
import { newFacility } from "../../../src/editor/doc";

describe("groupOutliner", () => {
  it("groups shell and start with defaults present", () => {
    const f = newFacility("r");
    const groups = groupOutliner(f);
    const shell = groups.find((g) => g.title === "Shell");
    const start = groups.find((g) => g.title === "Start");
    expect(shell?.rows).toHaveLength(f.shell.length);
    expect(start?.rows).toEqual([{ kind: "start", id: "start" }]);
    expect(groups.find((g) => g.title === "Voxels")).toBeUndefined();
  });
  it("adds voxel and bench groups when present", () => {
    const f = newFacility("r");
    f.prims = [{ id: "prim-1", shape: "box", pos: [0, 0.5, 0], size: [1, 1, 1], colour: "#fff", behaviour: "solid" }];
    f.benches = [{ id: "bench-1", kind: "press", pos: [0, 1, 0], facing: 0, reach: 1.5 }];
    f.voxels = { size: 0.1, origin: [0, 0, 0], fills: [{ min: [0, 0, 0], max: [1, 1, 1], material: "floor-concrete" }] };
    const groups = groupOutliner(f);
    expect(groups.find((g) => g.title === "Prims")?.rows[0]).toEqual({ kind: "prim", id: "prim-1" });
    expect(groups.find((g) => g.title === "Benches")?.rows[0]).toEqual({ kind: "bench", id: "bench-1" });
    expect(groups.find((g) => g.title === "Voxels")?.rows[0]).toEqual({ kind: "voxels", id: "voxels" });
  });
});
