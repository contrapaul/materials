import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { hardnessTest, type Sample } from "../../src/sim/experiments";
import { BENCH_MATERIALS, materialByName } from "../../src/sim/materials";
import { hardnessPressure, toVickers } from "../../src/sim/results";
import { grooveWidth, SCRATCH, scratchTest, type ScratchExperiment } from "../../src/sim/scratch";
import { measuresOf } from "../../src/training/measures";
import { STATE_STRIDE } from "../../src/sim/lattice";

// Scratch test on the hardness bench: a diamond stylus at a set load slides
// across the block and cuts a groove whose width follows from the
// material's hardness. Cut cells are gone (state float 10).

function scratch(name: string, load: number): { exp: ScratchExperiment; samples: Sample[] } {
  const exp = scratchTest({ materialId: materialByName(name).id, load });
  const samples: Sample[] = [];
  while (!exp.done) { exp.next(); samples.push(exp.read(exp.lattice.out)); }
  return { exp, samples };
}
function groove(name: string, load: number): number {
  const r = scratch(name, load);
  return measuresOf(r.exp, r.samples).groove ?? 0;
}

describe("scratch", () => {
  test("stored hardness matches what the indenter measures (within 20%)", () => {
    for (const m of BENCH_MATERIALS) {
      const exp = hardnessTest({ materialId: m.id });
      const s = new CpuSolver(exp.lattice);
      const out: Sample[] = [];
      let k = 0;
      while (!exp.done) { s.step(exp.next()); if (++k % 5 === 0) out.push(exp.read(exp.lattice.out)); }
      const hv = toVickers(hardnessPressure(out));
      expect(m.hardness, m.name).toBeDefined();
      expect(Math.abs(m.hardness! - hv) / hv, m.name).toBeLessThan(0.2);
    }
  }, 300000);

  test("groove width: w = sqrt(8F / (pi H))", () => {
    // Mild steel, 130 HV, at 10 N: about 0.14 mm.
    expect(grooveWidth(10, 130) * 1000).toBeCloseTo(0.14, 2);
    expect(grooveWidth(40, 130)).toBeCloseTo(2 * grooveWidth(10, 130), 9);
  });

  test("a light load leaves no groove on a hard material", () => {
    const { exp } = scratch("glass", 10);
    expect(exp.scratch.removed).toBe(0);
    expect(groove("glass", 10)).toBe(0);
  });

  test("a strong enough load cuts, and the cut cells are gone", () => {
    const { exp } = scratch("glass", 100);
    let gone = 0;
    for (let i = 0; i < exp.lattice.n; i++) if (exp.lattice.state[i * STATE_STRIDE + 10] === 1) gone++;
    expect(gone).toBe(exp.scratch.removed);
    expect(gone).toBeGreaterThan(0);
  });

  test("softer materials get wider grooves at the same load", () => {
    const order = ["glass", "mild steel", "copper", "ABS", "rubber"].map((n) => groove(n, 100));
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]!);
  });

  test("the measured groove is within a voxel of the rule", () => {
    const w = groove("copper", 100);
    const rule = grooveWidth(100, materialByName("copper").hardness!) * 1000;
    expect(Math.abs(w - rule)).toBeLessThanOrEqual(SCRATCH.h * 1000 * 1.01);
  });

  test("the stylus crosses the block and the run ends", () => {
    const { exp, samples } = scratch("aluminium", 10);
    expect(samples.length).toBe(SCRATCH.frames);
    expect(samples.at(-1)!.strain).toBeCloseTo((SCRATCH.end - SCRATCH.start) * SCRATCH.h * 1000, 6);
    expect(exp.scratch.status).toBe("done");
  });
});
