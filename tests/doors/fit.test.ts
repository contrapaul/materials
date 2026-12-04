import { describe, expect, test } from "vitest";
import { fitOpening, type Cast } from "../../src/editor/tools/fit";

interface Box { min: [number, number, number]; max: [number, number, number] }

// Ray vs AABB, slab method. Returns distance to the first box along dir.
function makeCast(boxes: Box[]): Cast {
  return (origin, dir, max) => {
    let best: number | null = null;
    for (const b of boxes) {
      let t0 = -Infinity, t1 = Infinity;
      for (let i = 0; i < 3; i++) {
        const o = origin[i], d = dir[i];
        if (Math.abs(d) < 1e-9) {
          if (o < b.min[i] || o > b.max[i]) { t0 = 1; t1 = 0; break; }
          continue;
        }
        let ta = (b.min[i] - o) / d;
        let tb = (b.max[i] - o) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) { t0 = 1; t1 = 0; break; }
      }
      if (t0 > t1) continue;
      const t = t0 > 0 ? t0 : t1;
      if (t < 0 || t > max) continue;
      if (best === null || t < best) best = t;
    }
    return best;
  };
}

// A wall along x with an opening [-0.5, 0.5] in x, thickness 0.2 in z, height 3.
function xWallBoxes(): Box[] {
  return [
    { min: [-5, 0, -0.1], max: [-0.5, 3, 0.1] },
    { min: [0.5, 0, -0.1], max: [5, 3, 0.1] },
    { min: [-0.5, 2.1, -0.1], max: [0.5, 3, 0.1] },
  ];
}

// A wall along z with an opening [-0.5, 0.5] in z.
function zWallBoxes(): Box[] {
  return [
    { min: [-0.1, 0, -5], max: [0.1, 3, -0.5] },
    { min: [-0.1, 0, 0.5], max: [0.1, 3, 5] },
    { min: [-0.1, 2.1, -0.5], max: [0.1, 3, 0.5] },
  ];
}

describe("fitOpening", () => {
  test("fits an X wall doorway", () => {
    const r = fitOpening([0, 1, 0], makeCast(xWallBoxes()));
    expect(r).not.toBeNull();
    expect(r!.size[0]).toBeCloseTo(1.0);
    expect(r!.size[1]).toBeCloseTo(2.1);
    expect(r!.size[2]).toBeCloseTo(0.2);
    expect(r!.pos[0]).toBeCloseTo(0);
    expect(r!.pos[1]).toBeCloseTo(1.05);
  });
  test("fits a Z wall doorway", () => {
    const r = fitOpening([0, 1, 0], makeCast(zWallBoxes()));
    expect(r).not.toBeNull();
    expect(r!.size[2]).toBeCloseTo(1.0);
    expect(r!.size[0]).toBeCloseTo(0.2);
    expect(r!.size[1]).toBeCloseTo(2.1);
    expect(r!.pos[2]).toBeCloseTo(0);
  });
  test("measures the lintel height from the up ray", () => {
    const boxes: Box[] = [
      { min: [-5, 0, -0.1], max: [-0.4, 3, 0.1] },
      { min: [0.4, 0, -0.1], max: [5, 3, 0.1] },
      { min: [-0.4, 2.8, -0.1], max: [0.4, 3, 0.1] },
    ];
    const r = fitOpening([0, 1, 0], makeCast(boxes));
    expect(r!.size[1]).toBeCloseTo(2.8);
  });
  test("returns null in an open room with nothing to hit", () => {
    const r = fitOpening([0, 1, 0], makeCast([]));
    expect(r).toBeNull();
  });
  test("returns null when clicked on solid wall", () => {
    const boxes: Box[] = [{ min: [-5, 0, -0.1], max: [5, 3, 0.1] }];
    const r = fitOpening([0, 1, 0.11], makeCast(boxes));
    expect(r).toBeNull();
  });
});

describe("fitOpening from a click beyond the doorway", () => {
  test("a click 0.8 m inside the room still finds the wall line", () => {
    // Side walls of a room, far apart, so the old search saw no doorway.
    const boxes: Box[] = [...xWallBoxes(), { min: [-4.2, 0, -5], max: [-4, 3, 5] }, { min: [4, 0, -5], max: [4.2, 3, 5] }];
    const r = fitOpening([0.2, 1, 0.8], makeCast(boxes));
    expect(r).not.toBeNull();
    expect(r!.size[0]).toBeCloseTo(1.0);
    expect(r!.size[2]).toBeCloseTo(0.2);
    expect(r!.pos[0]).toBeCloseTo(0);
    expect(r!.pos[2]).toBeCloseTo(0);
  });
});
