import { describe, expect, it } from "vitest";
import { Grains, type Surface } from "../../src/debris/grains";

const grey: [number, number, number] = [0.5, 0.5, 0.5];

function run(g: Grains, seconds = 3, surface: Surface = () => 0) {
  for (let t = 0; t < seconds * 60; t++) g.step(1 / 60, surface);
}

describe("grains", () => {
  it("fall and come to rest on the surface", () => {
    const g = new Grains(100, 0.004, 9.81, 0.2, 7);
    g.spawn(0, 0.5, 0, grey, 3);
    expect(g.grains).toHaveLength(3);
    run(g);
    for (const q of g.grains) {
      expect(q.resting).toBe(true);
      expect(q.y).toBeCloseTo(0.002, 6); // half a grain above the surface
      expect(q.vy).toBe(0);
    }
  });

  it("land on a bench top at its own height", () => {
    const g = new Grains(100, 0.002, 9.81, 0, 5);
    g.spawn(0, 0.3, 0, grey, 1);
    run(g, 5, (x, z) => (Math.abs(x) < 0.5 && Math.abs(z) < 0.5 ? 0.9 : 0));
    expect(g.grains[0]!.resting).toBe(true);
    expect(g.grains[0]!.y).toBeCloseTo(0.901, 6);
  });

  it("a grain that starts under the surface still settles on it", () => {
    const g = new Grains(10, 0.002, 9.81, 0, 3);
    g.spawn(0, 0.1, 0, grey, 1);
    run(g, 2, () => 0.2);
    expect(g.grains[0]!.y).toBeCloseTo(0.201, 6);
  });

  it("caps the grains: the oldest go first", () => {
    const g = new Grains(50, 0.002, 9.81, 0, 1);
    for (let i = 0; i < 100; i++) g.spawn(i * 0.01, 0.2, 0, grey, 1);
    expect(g.grains).toHaveLength(50);
    expect(g.grains[0]!.x).toBeGreaterThan(0.09);
  });

  it("clear removes them all", () => {
    const g = new Grains(50, 0.002, 9.81, 0, 1);
    g.spawn(0, 0.2, 0, grey, 4);
    g.clear();
    expect(g.grains).toHaveLength(0);
  });
});
