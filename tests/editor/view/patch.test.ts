import { describe, it, expect } from "vitest";
import { patchFor } from "../../../src/editor/view/patch";

const d = (pos: [number, number, number], rotDeg: [number, number, number], scale: [number, number, number]) =>
  ({ pos, rotDeg, scale });

describe("patchFor", () => {
  it("prim: writes pos, rot in degrees and size", () => {
    expect(patchFor("prim", { shape: "box", pos: [0, 0, 0], size: [1, 1, 1] }, d([1, 2, 3], [0, 45, 0], [2, 3, 4]))).toEqual({
      pos: [1, 2, 3], rot: [0, 45, 0], size: [2, 3, 4],
    });
  });
  it("prim cylinder: keeps diameter across z", () => {
    expect(patchFor("prim", { shape: "cylinder", pos: [0, 0, 0], size: [1, 1, 1] }, d([0, 1, 0], [0, 0, 0], [0.5, 2, 0.5]))).toMatchObject({
      size: [0.5, 2, 0.5],
    });
  });
  it("door: pos and size only", () => {
    expect(patchFor("door", { pos: [0, 0, 0], size: [1, 2, 0.2] }, d([1, 0, 1], [0, 0, 0], [1.5, 2.1, 0.4]))).toEqual({
      pos: [1, 0, 1], size: [1.5, 2.1, 0.4],
    });
  });
  it("light: pos and rot, no size", () => {
    const out = patchFor("light", { pos: [0, 0, 0] }, d([1, 2, 3], [10, 20, 30], [1, 1, 1]));
    expect(out).toEqual({ pos: [1, 2, 3], rot: [10, 20, 30] });
  });
  it("bench: facing from yaw degrees, pos kept", () => {
    const out = patchFor("bench", { pos: [0, 0.9, 0] }, d([2, 0.9, 3], [0, 90, 0], [1, 1, 1]));
    expect(out).toEqual({ pos: [2, 0.9, 3], facing: Math.PI / 2 });
  });
  it("start: yaw from degrees, y preserved", () => {
    const out = patchFor("start", { pos: [1, 0, 2] }, d([3, 5, 4], [0, 180, 0], [1, 1, 1]));
    expect(out).toEqual({ pos: [3, 0, 4], yaw: Math.PI });
  });
});

describe("patchFor model", () => {
  it("turns about Y only and writes pos and rotY", () => {
    const out = patchFor("model", { pos: [1, 2, 3] }, d([4, 0.5, 6], [0, 45, 0], [1, 1, 1]));
    expect(out).toEqual({ pos: [4, 0.5, 6], rotY: 45 });
  });
});
