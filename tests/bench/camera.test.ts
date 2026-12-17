import { describe, expect, it } from "vitest";
import { easeInOutCubic, interpolatePose, ENTER_SECONDS, backKey } from "../../src/bench/camera";

describe("easeInOutCubic", () => {
  it("clamps and runs 0..1", () => {
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(2)).toBe(1);
  });
});

describe("interpolatePose", () => {
  const from = { pos: [0, 0, 3] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
  const to = { pos: [0, 1, -2] as [number, number, number], target: [0, 0.5, -4] as [number, number, number] };
  it("starts and ends exactly", () => {
    expect(interpolatePose(from, to, 0)).toEqual(from);
    expect(interpolatePose(from, to, 1)).toEqual(to);
  });
  it("stays inside the segment and is monotonic in t", () => {
    const a = interpolatePose(from, to, 0.3);
    const b = interpolatePose(from, to, 0.7);
    expect(a.pos[2]).toBeLessThan(from.pos[2]);
    expect(a.pos[2]).toBeGreaterThan(to.pos[2]);
    expect(b.pos[2]).toBeLessThan(a.pos[2]);
  });
  it("ENTER_SECONDS is about half a second", () => {
    expect(ENTER_SECONDS).toBeGreaterThan(0.4);
    expect(ENTER_SECONDS).toBeLessThanOrEqual(0.8);
  });
});

import { BENCH_VIEW, viewKey } from "../../src/bench/camera";

describe("viewKey", () => {
  it("turns, tilts and zooms from the arrows and + and -", () => {
    expect(viewKey("ArrowLeft")).toEqual({ turn: BENCH_VIEW.keyTurn, tilt: 0, zoom: 1 });
    expect(viewKey("ArrowRight")).toEqual({ turn: -BENCH_VIEW.keyTurn, tilt: 0, zoom: 1 });
    expect(viewKey("ArrowUp")).toEqual({ turn: 0, tilt: -BENCH_VIEW.keyTurn, zoom: 1 });
    expect(viewKey("ArrowDown")).toEqual({ turn: 0, tilt: BENCH_VIEW.keyTurn, zoom: 1 });
    expect(viewKey("Equal")!.zoom).toBeLessThan(1);
    expect(viewKey("NumpadAdd")!.zoom).toBeLessThan(1);
    expect(viewKey("Minus")!.zoom).toBeGreaterThan(1);
    expect(viewKey("NumpadSubtract")!.zoom).toBeGreaterThan(1);
  });
  it("ignores other keys", () => {
    expect(viewKey("KeyW")).toBeNull();
    expect(viewKey("KeyE")).toBeNull();
  });
});

describe("backKey", () => {
  it("leaves the bench on Escape, and on E unless typing in a field", () => {
    expect(backKey("Escape", "Escape", "select")).toBe(true);
    expect(backKey("e", "KeyE", "canvas")).toBe(true);
    expect(backKey("e", "KeyE", "select")).toBe(false); // picks an option starting with e
    expect(backKey("e", "KeyE", "input")).toBe(false);
    expect(backKey("w", "KeyW", "canvas")).toBe(false);
  });
});
