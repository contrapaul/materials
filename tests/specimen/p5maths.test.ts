import { describe, expect, it } from "vitest";
import { eatenFraction, streamSpawnCount, capStream, tintContents } from "../../src/specimen/maths";

describe("tintContents", () => {
  it("returns the contents colour at 0 eaten", () => {
    const [r, g, b] = tintContents("#d8f0a0", "#b0702a", 0);
    expect(r).toBeCloseTo(0.847, 2); expect(g).toBeCloseTo(0.941, 2); expect(b).toBeCloseTo(0.627, 2);
  });
  it("returns the rust colour at 1 eaten", () => {
    const [r, g, b] = tintContents("#d8f0a0", "#b0702a", 1);
    expect(r).toBeCloseTo(0.690, 2); expect(g).toBeCloseTo(0.439, 2); expect(b).toBeCloseTo(0.165, 2);
  });
  it("clamps the fraction", () => {
    expect(tintContents("#000000", "#ffffff", 5)).toEqual([1, 1, 1]);
    expect(tintContents("#000000", "#ffffff", -1)).toEqual([0, 0, 0]);
  });
});

describe("eatenFraction", () => {
  it("is the lost mass over the starting mass, clamped", () => {
    expect(eatenFraction(0.5, 1)).toBe(0.5);
    expect(eatenFraction(2, 1)).toBe(1);
    expect(eatenFraction(-1, 1)).toBe(0);
  });
  it("returns 0 when the starting mass is 0", () => {
    expect(eatenFraction(1, 0)).toBe(0);
  });
});

describe("streamSpawnCount", () => {
  it("is 0 at no flow", () => {
    expect(streamSpawnCount(0, 1 / 60)).toBe(0);
    expect(streamSpawnCount(-1, 1 / 60)).toBe(0);
  });
  it("scales with the flow", () => {
    const a = streamSpawnCount(1.2e-5, 1 / 60);
    const b = streamSpawnCount(2.4e-5, 1 / 60);
    expect(b).toBeGreaterThan(a);
  });
  it("never goes below 0", () => {
    expect(streamSpawnCount(1e-9, 1 / 60)).toBe(0);
  });
});

describe("capStream", () => {
  it("keeps everything up to the cap", () => {
    expect(capStream([1, 2, 3], 5)).toEqual([1, 2, 3]);
  });
  it("drops the oldest past the cap", () => {
    expect(capStream([1, 2, 3, 4], 2)).toEqual([3, 4]);
  });
});
