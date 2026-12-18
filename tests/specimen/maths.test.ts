import { describe, expect, it } from "vitest";
import {
  blendColourRgb,
  hexToRgb,
  instanceColour,
  instanceColourRgb,
  instanceScale,
  isBroken,
  rgbToHex,
} from "../../src/specimen/maths";

describe("colour maths", () => {
  it("hexToRgb parses with and without hash", () => {
    expect(hexToRgb("#ff0000")).toEqual([1, 0, 0]);
    expect(hexToRgb("00ff00")).toEqual([0, 1, 0]);
    expect(() => hexToRgb("nope")).toThrow();
  });

  it("rgbToHex is the inverse", () => {
    expect(rgbToHex(1, 0, 0)).toBe("#ff0000");
    expect(rgbToHex(0.5, 0.5, 0.5)).toBe("#808080");
  });

  it("instanceColour warms base to hot by utilisation", () => {
    expect(instanceColour("#000000", "#ffffff", 0, 0)).toBe("#000000");
    expect(instanceColour("#000000", "#ffffff", 1, 0)).toBe("#ffffff");
  });

  it("instanceColour darkens by damage", () => {
    const damaged = instanceColour("#ffffff", "#ffffff", 0, 1);
    expect(damaged).toBe("#666666");
  });

  it("instanceColourRgb matches instanceColour", () => {
    const [r, g, b] = instanceColourRgb("#8a9199", "#ff5a1f", 0.4, 0.2);
    expect(rgbToHex(r, g, b)).toBe(instanceColour("#8a9199", "#ff5a1f", 0.4, 0.2));
  });

  it("blendColourRgb clamps utilisation and damage", () => {
    const [r] = blendColourRgb([0, 0, 0], [1, 1, 1], 2, 0);
    expect(r).toBe(1);
    const [r2] = blendColourRgb([1, 1, 1], [1, 1, 1], 0, 3);
    expect(r2).toBeCloseTo(0.4, 5);
  });
});

describe("instanceScale", () => {
  it("keeps spacing and never goes below a floor", () => {
    const [x, y, z] = instanceScale([1.2, 0, 0.0001], false, 0.35);
    expect(x).toBeCloseTo(1.2);
    expect(y).toBeCloseTo(0.05);
    expect(z).toBeCloseTo(0.05);
  });

  it("shrinks broken nodes to brokenScale", () => {
    const [x, y, z] = instanceScale([2, 2, 2], true, 0.35);
    expect(x).toBeCloseTo(0.7);
    expect(y).toBeCloseTo(0.7);
    expect(z).toBeCloseTo(0.7);
  });
});

describe("isBroken", () => {
  it("is broken only when it had bonds and none remain", () => {
    expect(isBroken(3, 0)).toBe(true);
    expect(isBroken(3, 1)).toBe(false);
    expect(isBroken(0, 0)).toBe(false);
  });
});

import { temperatureColourRgb, thermalColourRgb, puddlePosition, hexToRgb as _h } from "../../src/specimen/maths";

describe("temperature colour", () => {
  const stops = [
    { t: 400, colour: null as string | null },
    { t: 500, colour: "#7a1e12" },
    { t: 900, colour: "#ff7a1f" },
    { t: 1300, colour: "#fff3c4" },
  ];
  it("keeps the material colour below the first stop", () => {
    expect(temperatureColourRgb([0.5, 0.5, 0.5], 20, stops)).toEqual([0.5, 0.5, 0.5]);
  });
  it("reaches the stop colours at the stops", () => {
    for (const [t, hex] of [[500, "#7a1e12"], [900, "#ff7a1f"], [1300, "#fff3c4"]] as const) {
      const got = temperatureColourRgb([0.5, 0.5, 0.5], t, stops);
      const want = _h(hex);
      for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k], 6);
    }
  });
  it("blends linearly between two stops", () => {
    const [r, g, b] = temperatureColourRgb([0.5, 0.5, 0.5], 700, stops);
    const lo = _h("#7a1e12"), hi = _h("#ff7a1f");
    expect(r).toBeCloseTo(lo[0] + (hi[0] - lo[0]) * 0.5, 5);
    expect(g).toBeCloseTo(lo[1] + (hi[1] - lo[1]) * 0.5, 5);
    expect(b).toBeCloseTo(lo[2] + (hi[2] - lo[2]) * 0.5, 5);
  });
  it("holds the top colour above the last stop", () => {
    expect(temperatureColourRgb([0, 0, 0], 2000, stops)).toEqual(_h("#fff3c4"));
  });
});

describe("thermal camera", () => {
  it("maps cold to blue and hot to red", () => {
    for (const t of [20, 800]) {
      const got = thermalColourRgb(t, 20, 800, "#1630a8", "#ff2a1a");
      const want = _h(t === 20 ? "#1630a8" : "#ff2a1a");
      for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k], 6);
    }
  });
  it("clamps and blends mid-range", () => {
    const [r, , b] = thermalColourRgb(410, 20, 800, "#1630a8", "#ff2a1a");
    const lo = _h("#1630a8"), hi = _h("#ff2a1a");
    expect(r).toBeCloseTo(lo[0] + (hi[0] - lo[0]) * 0.5, 5);
    expect(b).toBeCloseTo(lo[2] + (hi[2] - lo[2]) * 0.5, 5);
    for (const t of [0, 900]) {
      const got = thermalColourRgb(t, 20, 800, "#1630a8", "#ff2a1a");
      const want = _h(t === 0 ? "#1630a8" : "#ff2a1a");
      for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k], 6);
    }
  });
});

describe("puddle placement", () => {
  it("drops to the hearth and spreads outward from centre", () => {
    expect(puddlePosition(2, 5, 2, 3, 3, 1.5)).toEqual([3 + (2 - 3) * 1.5, 0, 3 + (2 - 3) * 1.5]);
    expect(puddlePosition(3, 9, 3, 3, 3, 1.5)).toEqual([3, 0, 3]);
  });
});

import { glowAmount } from "../../src/specimen/maths";

describe("glowAmount (G7 hot glow)", () => {
  it("is none below start, rises to strength at full, then holds", () => {
    expect(glowAmount(20, 500, 1300, 1.6)).toBe(0);
    expect(glowAmount(500, 500, 1300, 1.6)).toBe(0);
    expect(glowAmount(900, 500, 1300, 1.6)).toBeCloseTo(0.8);
    expect(glowAmount(1300, 500, 1300, 1.6)).toBeCloseTo(1.6);
    expect(glowAmount(3000, 500, 1300, 1.6)).toBeCloseTo(1.6);
    expect(glowAmount(NaN, 500, 1300, 1.6)).toBe(0);
  });
});
