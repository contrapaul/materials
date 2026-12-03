import { describe, expect, test } from "vitest";
import { Dust, type DustOptions, type Ground } from "../../src/specimen/dust";

const opts: DustOptions = { max: 300, perVoxel: 2, size: 0.5, gravity: 60, kick: 4, seed: 3 };
const flat: Ground = () => 0;
const grey: [number, number, number] = [0.5, 0.5, 0.5];

function run(d: Dust, ground: Ground, seconds = 3) {
  for (let t = 0; t < seconds * 60; t++) d.step(1 / 60, ground);
}

describe("dust", () => {
  test("grains fall, land on the ground and stop", () => {
    const d = new Dust(opts);
    d.spawn(0, 5, 0, grey);
    run(d, flat);
    expect(d.grains.length).toBe(2);
    for (const g of d.grains) {
      expect(g.resting).toBe(true);
      expect(g.y).toBeGreaterThanOrEqual(opts.size / 2 - 1e-9);
    }
  });

  test("capped: the oldest grains go first", () => {
    const d = new Dust(opts);
    for (let i = 0; i < 400; i++) d.spawn(i, 5, 0, grey);
    expect(d.grains.length).toBe(opts.max);
    expect(d.grains[0]!.x).toBeGreaterThan(90);
  });

  test("same seed, same heap", () => {
    const a = new Dust(opts), b = new Dust(opts);
    for (const d of [a, b]) { for (let i = 0; i < 60; i++) d.spawn(0, 8, 0, grey); run(d, flat); }
    expect(a.grains.map((g) => [g.x, g.y, g.z])).toEqual(b.grains.map((g) => [g.x, g.y, g.z]));
  });

  test("grains poured on one spot make a heap with a sand-like slope", () => {
    const d = new Dust({ ...opts, kick: 0 });
    for (let i = 0; i < 100; i++) { d.spawn(0.1, 6, 0.1, grey); run(d, flat, 0.5); }
    const top = new Map<string, number>();
    for (const g of d.grains) {
      const k = `${Math.floor(g.x / opts.size)},${Math.floor(g.z / opts.size)}`;
      top.set(k, Math.max(top.get(k) ?? 0, g.y));
    }
    expect(top.size).toBeGreaterThan(9); // it spread, not one tall column
    for (const [k, h] of top) {
      const [i, j] = k.split(",").map(Number) as [number, number];
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        const n = top.get(`${i + di},${j + dj}`);
        if (n !== undefined) expect(Math.abs(h - n)).toBeLessThanOrEqual(opts.size + 1e-9);
      }
    }
  });

  test("grains land on a raised block where it is, and the bench beside it", () => {
    const block: Ground = (x) => (x < 5 ? 3 : 0);
    const d = new Dust({ ...opts, kick: 0 });
    d.spawn(2, 6, 0, grey);
    d.spawn(8, 6, 0, grey);
    run(d, block);
    const ys = d.grains.map((g) => g.y).sort((p, q) => p - q);
    expect(ys[0]).toBeCloseTo(opts.size / 2, 6);
    expect(ys.at(-1)).toBeGreaterThanOrEqual(3);
  });
});
