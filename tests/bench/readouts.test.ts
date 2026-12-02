import { describe, expect, it } from "vitest";
import { peakStress, strainAtBreak, stiffnessEstimate } from "../../src/bench/readouts";

const samples = [
  { strain: 0, stress: 0 },
  { strain: 0.1, stress: 100 },
  { strain: 0.2, stress: 200 },
  { strain: 0.3, stress: 300 },
  { strain: 0.4, stress: 250 },
];

describe("peakStress", () => {
  it("returns the max", () => {
    expect(peakStress(samples)).toBe(300);
    expect(peakStress([])).toBe(0);
  });
});

describe("strainAtBreak", () => {
  it("returns the last strain", () => {
    expect(strainAtBreak(samples)).toBe(0.4);
    expect(strainAtBreak([])).toBe(0);
  });
});

describe("stiffnessEstimate", () => {
  it("is the slope across the 15-45% window", () => {
    const s = stiffnessEstimate(samples);
    expect(s).not.toBeNull();
    expect(s!).toBeCloseTo((200 - 100) / (0.2 - 0.1), 0);
  });
  it("returns null for empty samples", () => {
    expect(stiffnessEstimate([])).toBeNull();
  });
  it("returns null for a flat range", () => {
    expect(stiffnessEstimate([{ strain: 0.1, stress: 1 }])).toBeNull();
  });
});
