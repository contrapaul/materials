import { describe, expect, test } from "vitest";
import {
  benchPlacement,
  doorPlacement,
  facingToward,
  lightPos,
  sitOnSurface,
  snap,
} from "../../../src/editor/tools/place";

describe("snap", () => {
  test("rounds to the step", () => {
    expect(snap(1.13)).toBeCloseTo(1.1);
    expect(snap(1.16)).toBeCloseTo(1.2);
    expect(snap(1.0, 0.5)).toBe(1.0);
  });
});

describe("sitOnSurface", () => {
  test("a box on the floor sits on top of it", () => {
    const pos = sitOnSurface({ x: 1.03, y: 0, z: 2.07 }, { x: 0, y: 1, z: 0 }, [1, 1, 1]);
    expect(pos).toEqual([1.0, 0.5, 2.1]);
  });
  test("a box on a wall sits out from it", () => {
    const pos = sitOnSurface({ x: 3.02, y: 1, z: 0.02 }, { x: 1, y: 0, z: 0 }, [1, 1, 1]);
    expect(pos[0]).toBeCloseTo(3.5);
    expect(pos[1]).toBeCloseTo(1.0);
  });
});

describe("facingToward", () => {
  test("points at the camera, rounded to 90 degrees", () => {
    expect(facingToward({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 5 })).toBe(0);
    expect(facingToward({ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0.2 })).toBeCloseTo(Math.PI / 2);
    expect(facingToward({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -5 })).toBeCloseTo(Math.PI);
  });
  test("a dead straight line falls back to 0", () => {
    expect(facingToward({ x: 1, y: 0, z: 1 }, { x: 1, y: 5, z: 1 })).toBe(0);
  });
});

describe("lightPos", () => {
  test("offsets 0.3 m out of the surface, snapped", () => {
    expect(lightPos({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toEqual([0, 0.3, 0]);
    expect(lightPos({ x: 1.02, y: 2, z: 0 }, { x: 1, y: 0, z: 0 })).toEqual([1.3, 2.0, 0]);
  });
});

describe("doorPlacement", () => {
  test("a door on an x-wall is thin in x", () => {
    const { pos, size } = doorPlacement({ x: 6, y: 1.5, z: 1 }, { x: 1, y: 0, z: 0 });
    expect(size).toEqual([0.2, 2.1, 1.0]);
    expect(pos[0]).toBeCloseTo(6.1);
    expect(pos[1]).toBe(1.05);
  });
  test("a door on a z-wall is thin in z", () => {
    const { size } = doorPlacement({ x: 0, y: 1.5, z: -5 }, { x: 0, y: 0, z: 1 });
    expect(size).toEqual([1.0, 2.1, 0.2]);
  });
});

describe("benchPlacement", () => {
  test("a floor click adds a bench-top prim and puts the bench on top", () => {
    const { facing, benchPos, topPrim } = benchPlacement(
      { x: 1.02, y: 0, z: 2.03 }, { x: 0, y: 1, z: 0 }, { x: 1.02, y: 0, z: 3.03 },
    );
    expect(facing).toBe(0);
    expect(benchPos).toEqual([1.0, 0.9, 2.0]);
    expect(topPrim?.pos).toEqual([1.0, 0.45, 2.0]);
    expect(topPrim?.size).toEqual([2.4, 0.9, 0.9]);
  });
  test("a non-floor click adds no prim", () => {
    const { topPrim } = benchPlacement({ x: 0, y: 1.02, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1.02, z: 2 });
    expect(topPrim).toBeNull();
  });
});
