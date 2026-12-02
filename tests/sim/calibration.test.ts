import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { hardnessTest, impactTest, pressTest, scaleTest, type Experiment, type Sample } from "../../src/sim/experiments";
import { materialByName, MATERIALS } from "../../src/sim/materials";
import { hardnessPressure, impactEnergy, scaleReading, stressAt, toVickers } from "../../src/sim/results";

// P3 calibration (docs/plan/P3.md): each rig's reading against the table,
// with bands set from probe runs, and the ranking always right where the
// lattice can get it right. Known misses are tested as misses, so a change
// that fixes one shows up here.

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
    for (const m of MATERIALS) {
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

/** Stress at 2% strain on an 8-voxel cube, MPa. */
function pressAt2(name: string): number {
  return stressAt(run(pressTest({ materialId: id(name), size: [8, 8, 8], squash: 0.03 })), 0.02)!;
}

describe("press", () => {
  test.each([
    ["mild steel", 0.25],
    ["aluminium", 0.25],
    ["copper", 0.5],
    ["oak", 0.25],
    ["ABS", 0.5],
  ])("%s at 2%% strain within its band of the table", (name, band) => {
    within(pressAt2(name), materialByName(name).compressive, band);
  });

  test.each(["cast iron", "acrylic"])("brittle %s crushes within 25%% of the table", (name) => {
    const s = run(pressTest({ materialId: id(name), size: [8, 8, 8], squash: 0.08 }));
    const peak = Math.max(...s.map((x) => x.stress));
    within(peak, materialByName(name).compressive, 0.25);
    expect(s[s.length - 1]!.stress).toBeLessThan(0.1 * peak); // it broke
  });

  test("known miss: glass splits far below its table strength", () => {
    // A spring lattice splits sideways at about 1/Poisson times the tensile
    // strength (4x), not the 20x of real glass. PLAN.md open question 4.
    const s = run(pressTest({ materialId: id("glass"), size: [8, 8, 8], squash: 0.03 }));
    expect(Math.max(...s.map((x) => x.stress))).toBeLessThan(0.5 * materialByName("glass").compressive);
  });
});

describe("impact", () => {
  const energy = (name: string) => impactEnergy(run(impactTest({ materialId: id(name) }), 20));
  const ductile = ["mild steel", "copper", "aluminium", "ABS"].map(energy);
  // Oak is left out of both: it yields on its squashed side and lands
  // between them (about 8 J), as wood does.
  const brittle = ["cast iron", "glass", "concrete", "acrylic"].map(energy);

  test("ductile materials absorb at least 5 times the toughest brittle one", () => {
    expect(Math.min(...ductile)).toBeGreaterThan(5 * Math.max(...brittle));
  });

  test("steel absorbs the most and glass the least of these", () => {
    expect(ductile[0]).toBe(Math.max(...ductile));
    expect(brittle[1]).toBe(Math.min(...brittle, ...ductile));
  });

  test("steel lands in its probe band (about 320 J on a 10 by 10 mm bar)", () => {
    within(ductile[0]!, 320, 0.25);
  });
});

describe("hardness", () => {
  const hv = (name: string) => toVickers(hardnessPressure(run(hardnessTest({ materialId: id(name) }), 5)));

  test("mild steel within 25% of 130 HV", () => {
    within(hv("mild steel"), 130, 0.25);
  });

  test("ranks cast iron, steel, aluminium, copper, acrylic, ABS, rubber, clay", () => {
    const v = ["cast iron", "mild steel", "aluminium", "copper", "acrylic", "ABS", "rubber", "modelling clay"].map(hv);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThan(v[i - 1]!);
  });

  test("known miss: glass cracks under the indenter and reads softer than steel", () => {
    // Real glass is about 4 times harder than mild steel. PLAN.md open question 4.
    expect(hv("glass")).toBeLessThan(hv("mild steel"));
  });
});
