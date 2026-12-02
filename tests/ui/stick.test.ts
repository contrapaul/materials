import { describe, it, expect } from "vitest";
import { stickVector } from "../../src/ui/stick";

describe("stickVector", () => {
  it("returns zero for no drag or no radius", () => {
    expect(stickVector(0, 0, 50)).toEqual({ x: 0, y: 0 });
    expect(stickVector(10, 10, 0)).toEqual({ x: 0, y: 0 });
  });

  it("keeps direction and scales by distance", () => {
    const v = stickVector(30, 0, 60);
    expect(v.x).toBeCloseTo(0.5);
    expect(v.y).toBeCloseTo(0);
  });

  it("clamps to 1 at and beyond the radius", () => {
    const v = stickVector(-40, -40, 50);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
    expect(v.x).toBeCloseTo(-Math.SQRT1_2);
    expect(v.y).toBeCloseTo(-Math.SQRT1_2);
    const far = stickVector(1000, 0, 50);
    expect(far.x).toBeCloseTo(1);
  });
});
