import { describe, expect, it } from "vitest";
import { easeInOutCubic, interpolatePose, ENTER_SECONDS } from "../../src/bench/camera";

describe("easeInOutCubic", () => {
  it("clamps and runs 0..1", () => {
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(2)).toBe(1);
  });
});

describe("interpolatePose", () => {
  const from = { pos: [0, 0, 3] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
  const to = { pos: [0, 1, -2] as [number, number, number], target: [0, 0.5, -4] as [number, number, number] };
  it("starts and ends exactly", () => {
    expect(interpolatePose(from, to, 0)).toEqual(from);
    expect(interpolatePose(from, to, 1)).toEqual(to);
  });
  it("stays inside the segment and is monotonic in t", () => {
    const a = interpolatePose(from, to, 0.3);
    const b = interpolatePose(from, to, 0.7);
    expect(a.pos[2]).toBeLessThan(from.pos[2]);
    expect(a.pos[2]).toBeGreaterThan(to.pos[2]);
    expect(b.pos[2]).toBeLessThan(a.pos[2]);
  });
  it("ENTER_SECONDS is about half a second", () => {
    expect(ENTER_SECONDS).toBeGreaterThan(0.4);
    expect(ENTER_SECONDS).toBeLessThanOrEqual(0.8);
  });
});
