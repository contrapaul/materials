import { describe, expect, it } from "vitest";
import { graphWindow, graphPoint } from "../../src/bench/graph";

const samples = [
  { strain: 0, stress: 0 },
  { strain: 0.5, stress: 100 },
  { strain: 1, stress: 80 },
];

describe("graphWindow", () => {
  it("returns the max of each axis", () => {
    const w = graphWindow(samples);
    expect(w.maxStrain).toBe(1);
    expect(w.maxStress).toBe(100);
  });
  it("never divides by zero", () => {
    const w = graphWindow([]);
    expect(w.maxStrain).toBeGreaterThan(0);
    expect(w.maxStress).toBeGreaterThan(0);
  });
});

describe("graphPoint", () => {
  it("maps the max strain to the right edge", () => {
    const w = graphWindow(samples);
    const [x] = graphPoint({ strain: 1, stress: 0 }, w, 300, 150, 30);
    expect(x).toBeCloseTo(300 - 10, 0);
  });
  it("maps the max stress to near the top", () => {
    const w = graphWindow(samples);
    const [, y] = graphPoint({ strain: 0, stress: 100 }, w, 300, 150, 30);
    expect(y).toBeCloseTo(10, 0);
  });
  it("keeps negative stress at the baseline", () => {
    const w = graphWindow(samples);
    const [, y] = graphPoint({ strain: 0.5, stress: -50 }, w, 300, 150, 30);
    expect(y).toBeCloseTo(150 - 30, 0);
  });
});
