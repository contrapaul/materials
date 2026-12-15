import { STATE_STRIDE } from "../../src/sim/lattice";
import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { blockHeight, latticePullTest, pressTest, type Experiment, type Sample } from "../../src/sim/experiments";
import { materialByName } from "../../src/sim/materials";

// The lattice calibration checks from PLAN.md 3.4: numbers within a band
// of the table, and the ranking always right.

function run(exp: Experiment, every = 50): Sample[] {
  const solver = new CpuSolver(exp.lattice);
  const samples: Sample[] = [];
  let step = 0;
  while (!exp.done) {
    solver.step(exp.next());
    if (++step % every === 0) samples.push(exp.read(exp.lattice.out));
  }
  samples.push(exp.read(exp.lattice.out));
  return samples;
}

/** Young's modulus in GPa from a slow lattice pull to a small strain. */
function measureE(name: string): number {
  const m = materialByName(name);
  const maxStrain = 0.4 * m.yield / (m.E * 1e3);
  const s = run(latticePullTest({ materialId: m.id, width: 5, length: 24, strainRate: maxStrain / 2, maxStrain }));
  const last = s[s.length - 1];
  return last.stress / last.strain / 1e3;
}

// These read the force the voxels themselves carry (latticePullTest), not
// a material curve: the benches read curves (PLAN.md 3.6), so these are
// what still proves the lattice under them behaves like the material.
describe("lattice tensile pull", () => {
  test("steel stiffness within 25% of 200 GPa", () => {
    expect(measureE("mild steel")).toBeGreaterThan(150);
    expect(measureE("mild steel")).toBeLessThan(250);
  });

  test("stiffness ranks steel, copper, aluminium, ABS", () => {
    const E = ["mild steel", "copper", "aluminium", "ABS"].map(measureE);
    for (let i = 1; i < E.length; i++) expect(E[i]).toBeLessThan(E[i - 1]);
  });

  test("glass snaps cleanly near 50 MPa", () => {
    const s = run(latticePullTest({ materialId: materialByName("glass").id, width: 5, length: 24, strainRate: 0.0005, maxStrain: 0.0012 }), 20);
    const peak = Math.max(...s.map((x) => x.stress));
    expect(peak).toBeGreaterThan(37.5);
    expect(peak).toBeLessThan(62.5);
    expect(Math.abs(s[s.length - 1].stress)).toBeLessThan(0.05 * peak);
  });

  test("steel yields, then keeps carrying load well past 5% strain", () => {
    const s = run(latticePullTest({ materialId: materialByName("mild steel").id, width: 5, length: 24, strainRate: 0.05, maxStrain: 0.08 }), 200);
    const at = (e: number) => s.find((x) => x.strain >= e)!.stress;
    expect(at(0.02)).toBeLessThan(200e3 * 0.02 / 5); // far below elastic: it yielded
    expect(at(0.075)).toBeGreaterThan(250);
  });
});

describe("press", () => {
  test("clay stays squashed and bulges out", () => {
    const exp = pressTest({ materialId: materialByName("modelling clay").id, size: [10, 10, 10], squash: 0.4, strainRate: 0.1 });
    run(exp, 1000);
    expect(blockHeight(exp.lattice)).toBeLessThan(10 * 0.7);
    let minx = Infinity, maxx = -Infinity;
    for (let i = 0; i < exp.lattice.n; i++) {
      minx = Math.min(minx, exp.lattice.state[i * STATE_STRIDE]);
      maxx = Math.max(maxx, exp.lattice.state[i * STATE_STRIDE]);
    }
    expect(maxx - minx + 1).toBeGreaterThan(11);
  });
});
