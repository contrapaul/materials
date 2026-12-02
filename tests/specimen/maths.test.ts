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
