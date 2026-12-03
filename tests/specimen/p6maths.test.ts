import { describe, expect, it } from "vitest";
import { waterTintRgb, lensTintRgb, spikeLayout, hexToRgb } from "../../src/specimen/maths";

describe("water tint", () => {
  it("is the cold colour at 20 C and the warm colour at 90 C", () => {
    expect(waterTintRgb("#2f6fd0", "#e8762f", 20)[0]).toBeCloseTo(hexToRgb("#2f6fd0")[0], 5);
    expect(waterTintRgb("#2f6fd0", "#e8762f", 90)[0]).toBeCloseTo(hexToRgb("#e8762f")[0], 5);
  });

  it("clamps outside 20..90 C", () => {
    expect(waterTintRgb("#2f6fd0", "#e8762f", 0)[2]).toBeCloseTo(hexToRgb("#2f6fd0")[2], 5);
    expect(waterTintRgb("#2f6fd0", "#e8762f", 100)[2]).toBeCloseTo(hexToRgb("#e8762f")[2], 5);
  });

  it("is warm-ish in the middle", () => {
    const mid = waterTintRgb("#2f6fd0", "#e8762f", 55);
    expect(mid[0]).toBeGreaterThan(hexToRgb("#2f6fd0")[0]);
    expect(mid[2]).toBeLessThan(hexToRgb("#2f6fd0")[2]);
  });
});

describe("lens tint", () => {
  it("is the base colour when clear and dark grey when full dark", () => {
    expect(lensTintRgb("#a8d8d0", "#2b2b2b", 0)[0]).toBeCloseTo(hexToRgb("#a8d8d0")[0], 5);
    expect(lensTintRgb("#a8d8d0", "#2b2b2b", 1)[0]).toBeCloseTo(hexToRgb("#2b2b2b")[0], 5);
  });

  it("clamps darkness above 1", () => {
    expect(lensTintRgb("#a8d8d0", "#2b2b2b", 2)[0]).toBeCloseTo(hexToRgb("#2b2b2b")[0], 5);
  });
});

describe("spike layout", () => {
  it("same seed gives the same layout", () => {
    expect(spikeLayout(7, 8, 18, 4, 1.0, 2.2)).toEqual(spikeLayout(7, 8, 18, 4, 1.0, 2.2));
  });

  it("different seeds give different layouts", () => {
    expect(spikeLayout(7, 8, 18, 4, 1.0, 2.2)).not.toEqual(spikeLayout(8, 8, 18, 4, 1.0, 2.2));
  });

  it("caps the count", () => {
    expect(spikeLayout(7, 50, 18, 4, 1.0, 2.2)).toHaveLength(12);
    expect(spikeLayout(7, 12, 18, 4, 1.0, 2.2)).toHaveLength(12);
    expect(spikeLayout(7, 3, 18, 4, 1.0, 2.2)).toHaveLength(3);
  });
});
