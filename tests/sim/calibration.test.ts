import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { scaleTest, type Experiment, type Sample } from "../../src/sim/experiments";
import { materialByName, BENCH_MATERIALS } from "../../src/sim/materials";
import { scaleReading } from "../../src/sim/results";

// P3 calibration (docs/plan/P3.md): the scale reads every density. The
// tensile, press, impact and hardness benches read material curves since
// 2026-12-14; their checks against the table are in curves.test.ts.

function run(exp: Experiment, every = 10): Sample[] {
  const solver = new CpuSolver(exp.lattice);
  const samples: Sample[] = [];
  let step = 0;
  while (!exp.done) {
    solver.step(exp.next());
    if (++step % every === 0) samples.push(exp.read(exp.lattice.out));
  }
  return samples;
}

const id = (name: string) => materialByName(name).id;
const within = (v: number, target: number, band: number) => {
  expect(v).toBeGreaterThan(target * (1 - band));
  expect(v).toBeLessThan(target * (1 + band));
};

describe("scale", () => {
  test("every material's density within 1% of the table", () => {
    for (const m of BENCH_MATERIALS) {
      const exp = scaleTest({ materialId: m.id });
      const r = scaleReading(exp, run(exp, 50))!;
      within(r.density, m.density, 0.01);
    }
  });

  test("a bigger block weighs more but has the same density", () => {
    const small = scaleTest({ materialId: id("aluminium"), size: 4 });
    const big = scaleTest({ materialId: id("aluminium"), size: 8 });
    const a = scaleReading(small, run(small, 50))!, b = scaleReading(big, run(big, 50))!;
    within(b.mass / a.mass, 8, 0.02);
    within(b.density, a.density, 0.01);
  });
});
