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
  it("is null while the specimen still carries load", () => {
    expect(strainAtBreak(samples)).toBeNull();
    expect(strainAtBreak([])).toBeNull();
  });
  it("is the strain where stress first falls below a tenth of the peak, after the peak", () => {
    const broken = [...samples, { strain: 0.45, stress: 20 }, { strain: 0.5, stress: 0 }];
    expect(strainAtBreak(broken)).toBe(0.45);
  });
});

describe("stiffnessEstimate", () => {
  it("is the slope of the elastic part, not the plastic plateau", () => {
    // Steel-like: 200 GPa up to 250 MPa, then nearly flat.
    const curve = [];
    for (let i = 0; i <= 500; i++) {
      const e = i * 0.0001;
      curve.push({ strain: e, stress: Math.min(200e3 * e, 250 + 500 * e) });
    }
    expect(stiffnessEstimate(curve)!).toBeCloseTo(200e3, -3);
  });
  it("returns null for empty samples", () => {
    expect(stiffnessEstimate([])).toBeNull();
  });
  it("returns null for a flat range", () => {
    expect(stiffnessEstimate([{ strain: 0.1, stress: 1 }])).toBeNull();
  });
});
