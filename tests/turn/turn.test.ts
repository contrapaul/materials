import { describe, expect, it } from "vitest";
import { fitTurn } from "../../src/specimen/maths";
import { SLOTS } from "../../src/sim/lattice";

// The 18 rest bond vectors, flattened (3 floats per slot), same order as SLOTS.
const REST54: number[] = [];
for (const [x, y, z] of SLOTS) REST54.push(x, y, z);

const ID: [number, number, number, number] = [0, 0, 0, 1];

type Mat = [number, number, number, number, number, number, number, number, number];

const rotX = (t: number): Mat => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (t: number): Mat => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (t: number): Mat => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };

/** now = m applied to every rest bond vector. */
function apply(m: Mat): number[] {
  const o: number[] = [];
  for (let s = 0; s < 54; s += 3) {
    const x = REST54[s]!, y = REST54[s + 1]!, z = REST54[s + 2]!;
    o.push(m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z);
  }
  return o;
}

function axisAngle(ax: number, ay: number, az: number, ang: number): [number, number, number, number] {
  const n = Math.hypot(ax, ay, az), s = Math.sin(ang / 2) / n;
  return [ax * s, ay * s, az * s, Math.cos(ang / 2)];
}

/** Compare two unit quaternions up to sign: 1 when they are the same turn. */
const match = (a: readonly number[], b: readonly number[]): number =>
  Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);

describe("fitTurn (P11 voxel turn)", () => {
  const ang = (30 * Math.PI) / 180;
  const out: [number, number, number, number] = [0, 0, 0, 0];

  it("recovers a cube's bonds turned 30 degrees about x", () => {
    expect(match(fitTurn(apply(rotX(ang)), REST54, ID, out), axisAngle(1, 0, 0, ang))).toBeCloseTo(1, 6);
  });
  it("recovers a cube's bonds turned 30 degrees about y", () => {
    expect(match(fitTurn(apply(rotY(ang)), REST54, ID, out), axisAngle(0, 1, 0, ang))).toBeCloseTo(1, 6);
  });
  it("recovers a cube's bonds turned 30 degrees about z", () => {
    expect(match(fitTurn(apply(rotZ(ang)), REST54, ID, out), axisAngle(0, 0, 1, ang))).toBeCloseTo(1, 6);
  });
  it("gives no turn for a stretched but unturned bond set", () => {
    const m: Mat = [1.5, 0, 0, 0, 1, 0, 0, 0, 0.7]; // stretch x, squash z, no rotation
    expect(match(fitTurn(apply(m), REST54, ID, out), ID)).toBeCloseTo(1, 5);
  });
  it("keeps the last turn when only 2 bonds are live", () => {
    const prev: [number, number, number, number] = axisAngle(0, 0, 1, 0.7);
    const now = new Array(54).fill(0);
    now[0] = 1; now[3] = -1; // only the +/- x pair (slots 0 and 1) are live
    expect(fitTurn(now, REST54, prev, out)).toEqual(prev);
  });
  it("updates the turn once 3 bonds are live", () => {
    const prev: [number, number, number, number] = axisAngle(0, 0, 1, 0.7);
    const full = apply(rotZ(ang));
    const now = new Array(54).fill(0);
    for (const s of [0, 2, 4]) { now[s] = full[s]!; now[s + 1] = full[s + 1]!; now[s + 2] = full[s + 2]!; }
    expect(match(fitTurn(now, REST54, prev, out), axisAngle(0, 0, 1, ang))).toBeGreaterThan(0.9);
  });
});
