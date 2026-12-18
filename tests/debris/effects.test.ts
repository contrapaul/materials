import { describe, expect, it } from "vitest";
import { Puffs, Sparks, type Puff } from "../../src/debris/effects";

const dt = 1 / 60;

function run(s: Sparks, seconds: number, floorY = -999) {
  for (let t = 0; t < Math.round(seconds / dt); t++) s.step(dt, floorY);
}

function runPuffs(p: Puffs, seconds: number) {
  for (let t = 0; t < Math.round(seconds / dt); t++) p.step(dt);
}

const grey: [number, number, number] = [0.6, 0.6, 0.6];

describe("sparks", () => {
  it("caps hold: never more than max, newest survive", () => {
    const s = new Sparks(10, 4, 9.81, [0.2, 0.5], 3);
    s.spawn(0, 1, 0, 25);
    expect(s.sparks).toHaveLength(10);
    // second spawn at a different x: after pushing past the cap, only
    // sparks from it can remain
    s.spawn(7, 1, 0, 10);
    expect(s.sparks).toHaveLength(10);
    for (const p of s.sparks) expect(p.x).toBe(7);
  });

  it("is deterministic: same seed, same spawns and steps, same state", () => {
    const a = new Sparks(50, 5, 9.81, [0.3, 0.6], 42);
    const b = new Sparks(50, 5, 9.81, [0.3, 0.6], 42);
    for (const s of [a, b]) {
      s.spawn(0, 0.5, 0, 7);
      s.step(dt, 0);
      s.spawn(1, 0.5, 1, 3);
    }
    run(a, 0.4, 0);
    run(b, 0.4, 0);
    expect(a.sparks).toEqual(b.sparks);
    expect(a.sparks.length).toBeGreaterThan(0);
  });

  it("starts biased upward with speed within [0.4, 1] of speed", () => {
    const s = new Sparks(200, 6, 9.81, [0.4, 0.8], 11);
    s.spawn(0, 1, 0, 200);
    for (const p of s.sparks) {
      expect(p.vy).toBeGreaterThanOrEqual(0);
      const sp = Math.hypot(p.vx, p.vy, p.vz);
      expect(sp).toBeGreaterThanOrEqual(6 * 0.4 - 1e-9);
      expect(sp).toBeLessThanOrEqual(6 + 1e-9);
    }
  });

  it("sparks are gone after their longest life has passed", () => {
    const s = new Sparks(100, 4, 9.81, [0.2, 0.5], 5);
    s.spawn(0, 1, 0, 50);
    run(s, 0.5 + dt);
    expect(s.sparks).toHaveLength(0);
  });

  it("a spark below the floor bounces once: vy flips sign and shrinks", () => {
    const s = new Sparks(10, 4, 9.81, [1, 2], 9);
    s.spawn(0, 0.5, 0, 1);
    const p = s.sparks[0]!;
    p.x = 0; p.z = 0;
    p.vx = 2; p.vy = -3; p.vz = 2; // drive it down through the floor
    p.y = -0.01;
    s.step(dt, 0);
    expect(p.vy).toBeGreaterThan(0);
    expect(p.vy).toBeLessThan(3);
    expect(p.vx).toBeCloseTo(1, 6);
    expect(p.vz).toBeCloseTo(1, 6);
  });
});

describe("puffs", () => {
  it("caps hold: never more than max, newest survive", () => {
    const p = new Puffs(5, [0.05, 0.2], 1, 0.3, 3);
    for (let i = 0; i < 20; i++) p.spawn(i, 1, 0, grey);
    expect(p.puffs).toHaveLength(5);
    // the five survivors are the last five spawned: their x carries the mark
    expect(p.puffs.map((q) => Math.round(q.x))).toContain(19);
    expect(p.puffs.map((q) => Math.round(q.x))).not.toContain(0);
  });

  it("is deterministic: same seed, same spawns and steps, same state", () => {
    const a = new Puffs(30, [0.05, 0.3], 0.8, 0.4, 77);
    const b = new Puffs(30, [0.05, 0.3], 0.8, 0.4, 77);
    for (const p of [a, b]) {
      p.spawn(0, 0.5, 0, grey);
      p.step(dt);
      p.spawn(1, 0.5, 1, grey);
    }
    runPuffs(a, 0.5);
    runPuffs(b, 0.5);
    expect(a.puffs).toEqual(b.puffs);
    expect(a.puffs.length).toBeGreaterThan(0);
  });

  it("puffs are gone after their longest life has passed", () => {
    const p = new Puffs(50, [0.05, 0.2], 0.6, 0.2, 5);
    for (let i = 0; i < 10; i++) p.spawn(0, 1, 0, grey);
    runPuffs(p, 0.6 * 1.2 + dt); // life jitters up to +20 percent
    expect(p.puffs).toHaveLength(0);
  });

  it("radius grows from start toward end and never passes end", () => {
    const p = new Puffs(10, [0.05, 0.2], 1, 0, 21);
    p.spawn(0, 1, 0, grey);
    const q = p.puffs[0]!;
    expect(q.radius).toBeCloseTo(0.05, 6);
    let prev = q.radius;
    for (let t = 0; t < Math.round(0.99 / dt); t++) {
      p.step(dt);
      expect(q.radius).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(q.radius).toBeLessThanOrEqual(0.2 + 1e-12);
      prev = q.radius;
    }
    expect(q.radius).toBeGreaterThan(0.15); // clearly on its way to end
  });

  it("alpha is 0 at birth, 1 at k = 0.25, 0 at the end", () => {
    const puff = (life: number, span: number): Puff => ({
      x: 0, y: 0, z: 0, rise: 0, radius: 0.05, endRadius: 0.2,
      life, span, rgb: grey,
    });
    expect(Puffs.alpha(puff(1, 1))).toBe(0);
    expect(Puffs.alpha(puff(0.75, 1))).toBeCloseTo(1, 6);
    expect(Puffs.alpha(puff(0, 1))).toBe(0);
  });
});
