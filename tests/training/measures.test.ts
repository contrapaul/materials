import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { impactTest, scaleTest, tensileTest, type Experiment, type Sample } from "../../src/sim/experiments";
import { materialByName } from "../../src/sim/materials";
import { smartTest } from "../../src/sim/smart";
import { breakStrain, compressiveStrength, measuresOf, MEASURES, offsetYield } from "../../src/training/measures";
import { pressTest } from "../../src/sim/experiments";
import { BENCH_KINDS } from "../../src/core/types";

// P7: what a finished run measures, for the notebook, stations and jobs.

function run(exp: Experiment, every = 10): Sample[] {
  const s: Sample[] = [];
  if (exp.solverless) {
    while (!exp.done) { exp.next(); s.push(exp.read(exp.lattice.out)); }
    return s;
  }
  const solver = new CpuSolver(exp.lattice);
  let k = 0;
  while (!exp.done) { solver.step(exp.next()); if (++k % every === 0) s.push(exp.read(exp.lattice.out)); }
  return s;
}
const id = (n: string) => materialByName(n).id;

describe("measures", () => {
  test("every bench kind lists its measures", () => {
    for (const k of BENCH_KINDS) expect(MEASURES[k].length).toBeGreaterThan(0);
  });

  test("offset yield and break strain on a made-up curve", () => {
    const s: Sample[] = [];
    for (let i = 0; i <= 500; i++) {
      const e = i * 0.0002;
      s.push({ strain: e, stress: e <= 0.002 ? 100000 * e : 200 + 1000 * (e - 0.002) });
    }
    s.push({ strain: 0.1002, stress: 5 });
    expect(offsetYield(s)).toBeGreaterThan(195);
    expect(offsetYield(s)).toBeLessThan(215);
    expect(breakStrain(s)).toBeCloseTo(0.1002, 6);
  });

  test("mild steel pulled: E near 200 GPa, a yield and a strength in the table's range", () => {
    const exp = tensileTest({ materialId: id("mild steel"), width: 5, length: 24 });
    const m = measuresOf(exp, run(exp));
    expect(m.E).toBeGreaterThan(150);
    expect(m.E).toBeLessThan(250);
    expect(m.yield).toBeGreaterThan(180);
    expect(m.yield).toBeLessThan(m.uts!);
    expect(m.elongation).toBeGreaterThan(10);
  }, 60000);

  test("the scale reads density; impact reads energy; glass has no yield", () => {
    const sc = scaleTest({ materialId: id("aluminium") });
    expect(measuresOf(sc, run(sc, 50)).density).toBeCloseTo(2700, -2);
    const im = impactTest({ materialId: id("glass") });
    expect(measuresOf(im, run(im, 20)).toughness).toBeGreaterThan(0);
    const gl = tensileTest({ materialId: id("glass"), width: 5, length: 24 });
    expect(measuresOf(gl, run(gl)).yield).toBeUndefined();
  }, 60000);

  test("smart rigs give their own measure", () => {
    const p = smartTest({ behaviour: "piezo" });
    expect(measuresOf(p, run(p)).voltage).toBeCloseTo(50, 0);
    const sm = smartTest({ behaviour: "shapeMemory" });
    expect(measuresOf(sm, run(sm)).recovered).toBe(100);
  });

  test("early-yielding metals still read their stiffness (P8)", () => {
    for (const [name, E] of [["stainless steel", 193], ["lead", 16]] as const) {
      const exp = tensileTest({ materialId: id(name), width: 5, length: 24 });
      const m = measuresOf(exp, run(exp));
      expect(m.E, name).toBeGreaterThan(E * 0.6);
      expect(m.E, name).toBeLessThan(E * 1.6);
    }
  }, 120000);

  test("compressive strength is the peak up to 2%, so a crushed block still reads", () => {
    expect(compressiveStrength([{ strain: 0.01, stress: 900 }, { strain: 0.02, stress: 0 }, { strain: 0.03, stress: 2000 }])).toBe(900);
    for (const name of ["glass", "alumina ceramic", "brick"]) {
      const exp = pressTest({ materialId: id(name), size: [8, 8, 8], squash: 0.03 });
      expect(measuresOf(exp, run(exp)).compressive, name).toBeGreaterThan(materialByName(name).compressive * 0.3);
    }
  }, 120000);
});
