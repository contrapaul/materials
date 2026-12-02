import { describe, expect, it } from "vitest";
import { armAngle, mean } from "../../src/specimen/maths";

describe("mean", () => {
  it("averages values", () => {
    expect(mean([1, 2, 3])).toBe(2);
  });
  it("returns 0 for empty", () => {
    expect(mean([])).toBe(0);
  });
});

describe("armAngle", () => {
  it("returns 0 when the edge is directly below the pivot", () => {
    // pivot 10, edge 0, length 10: cos = 1 -> 0
    expect(armAngle(10, 0, 10)).toBeCloseTo(0, 10);
  });
  it("returns PI/2 when the tip is at the pivot height", () => {
    // pivot 10, edge 10, length 10: cos = 0 -> PI/2
    expect(armAngle(10, 10, 10)).toBeCloseTo(Math.PI / 2, 10);
  });
  it("handles edge above pivot (arm past horizontal)", () => {
    // pivot 10, edge 11, length 10: cos = -0.1 -> past horizontal
    const t = armAngle(10, 11, 10);
    expect(10 - 10 * Math.cos(t)).toBeCloseTo(11, 10);
  });
  it("matches the tip position: pivotY - L*cos(theta) = target edge y", () => {
    const pivotY = 7, edgeY = 3, L = 7;
    const t = armAngle(pivotY, edgeY, L);
    expect(pivotY - L * Math.cos(t)).toBeCloseTo(edgeY, 10);
  });
});
