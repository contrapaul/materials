import { describe, expect, test } from "vitest";
import { validateFacility } from "../../src/level/validate";
import type { Facility } from "../../src/core/types";

const base: Facility = {
  meta: { id: "t", name: "t" },
  shell: [
    { id: "floor", pos: [0, -0.1, 0], size: [14, 0.2, 10], material: "floor-concrete" },
    { id: "wall-n", pos: [0, 2, -5], size: [14, 4.2, 0.2], material: "wall-white" },
  ],
  prims: [
    { id: "p1", shape: "box", pos: [3, 0.5, 0], size: [1, 1, 1], colour: "#fff", behaviour: "solid" },
  ],
  playerStart: { pos: [0, 0, 0] as [number, number, number], yaw: 0 },
  benches: [{ id: "b1", kind: "tensile", pos: [3, 1, 0], facing: 0 }],
};

describe("validateFacility", () => {
  test("clean facility has no problems", () => {
    expect(validateFacility(base)).toEqual([]);
  });

  test("unknown voxel material in shell and voxels", () => {
    const f = { ...base, shell: [{ ...base.shell[0], material: "nope" }, ...base.shell.slice(1)], voxels: { size: 0.1, origin: [0, 0, 0] as [number, number, number], fills: [{ min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number], material: "nope" }] } };
    const problems = validateFacility(f);
    expect(problems.some((p) => p.includes("unknown voxel material"))).toBe(true);
    expect(problems.some((p) => p.includes("voxel fill"))).toBe(true);
  });

  test("duplicate ids", () => {
    const f = { ...base, prims: [{ ...base.prims![0] }, { ...base.prims![0] }] };
    expect(validateFacility(f).some((p) => p.includes("duplicate id"))).toBe(true);
  });

  test("bench and player start outside shell bounds", () => {
    const f = { ...base, playerStart: { pos: [100, 0, 0] as [number, number, number], yaw: 0 }, benches: [{ id: "b1", kind: "tensile" as const, pos: [100, 1, 0] as [number, number, number], facing: 0 }] };
    const problems = validateFacility(f);
    expect(problems.some((p) => p.includes("player start outside"))).toBe(true);
    expect(problems.some((p) => p.includes("outside shell bounds"))).toBe(true);
  });

  test("player start inside a solid prim", () => {
    const f = { ...base, playerStart: { pos: [3, 0.5, 0] as [number, number, number], yaw: 0 } };
    expect(validateFacility(f).some((p) => p.includes("inside solid prim"))).toBe(true);
  });

  test("player start inside a locked door", () => {
    const f = { ...base, playerStart: { pos: [6.9, 1, 0] as [number, number, number], yaw: 0 }, doors: [{ id: "d1", pos: [6.9, 1, 0] as [number, number, number], size: [0.2, 2, 1] as [number, number, number], requires: ["material-properties"] }] };
    expect(validateFacility(f).some((p) => p.includes("inside door"))).toBe(true);
  });
});
