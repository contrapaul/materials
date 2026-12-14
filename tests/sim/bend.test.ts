import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { bendCurve, bendTest, BEAM_SECTIONS, sectionProperties, type BendExperiment } from "../../src/sim/bend";
import type { Experiment, Sample } from "../../src/sim/experiments";
import { findIslands } from "../../src/sim/islands";
import { BENCH_MATERIALS, materialByName } from "../../src/sim/materials";
import { measuresOf } from "../../src/training/measures";
import beams from "../../data/beams.json";

// HL structures (A3.2, B3.2): a beam on two supports, loaded at mid-span.
// The readings are beam theory on the table's values; the lattice shows
// the beam bending and is cut where a brittle beam snaps.

const h = beams.h;
const L = beams.span * h;

function dry(exp: Experiment): Sample[] {
  const out: Sample[] = [];
  const fine = exp.fineStrain ?? 0;
  while (!exp.done) {
    const last = out.at(-1)?.strain ?? 0;
    const n = Math.min(last < fine ? 10 : 120, exp.maxBatch ?? Infinity);
    for (let i = 0; i < n && !exp.done; i++) exp.next();
    out.push(exp.read(exp.lattice.out));
  }
  return out;
}

function wet(exp: Experiment) {
  // Read every 50 steps, as the bench reads between batches.
  const solver = new CpuSolver(exp.lattice);
  for (let i = 1; !exp.done; i++) {
    solver.step(exp.next());
    if (i % 50 === 0) exp.read(exp.lattice.out);
  }
  exp.read(exp.lattice.out);
}

const section = (id: string) => BEAM_SECTIONS.findIndex((s) => s.id === id);
const props = (id: string) => sectionProperties(BEAM_SECTIONS[section(id)]!, h);
const run = (name: string, id: string, working = 100) => {
  const exp = bendTest({ materialId: materialByName(name).id, section: section(id), workingLoad: working });
  return measuresOf(exp, dry(exp));
};
const close = (v: number | undefined, target: number, band: number, label = "") => {
  expect(v, label).toBeDefined();
  expect(Math.abs(v! - target) / target, `${label}: ${v} against ${target}`).toBeLessThan(band);
};

describe("beam sections", () => {
  test("every section uses the same amount of material", () => {
    const areas = BEAM_SECTIONS.map((s) => sectionProperties(s, h).area);
    for (const a of areas) expect(a).toBeCloseTo(areas[0]!, 12);
  });

  test("a solid rectangle has I = b d^3 / 12 and plastic modulus b d^2 / 4", () => {
    const sq = props("square");
    const b = 4 * h, d = 4 * h;
    expect(sq.I).toBeCloseTo((b * d ** 3) / 12, 15);
    expect(sq.Zp).toBeCloseTo((b * d ** 2) / 4, 12);
    expect(sq.c).toBeCloseTo(d / 2, 12);
  });

  test("a plank on edge is 16 times stiffer than the same plank laid flat", () => {
    expect(props("edge").I / props("flat").I).toBeCloseTo(16, 9);
  });

  test("the I-beam puts its material furthest out: highest I of all", () => {
    const I = BEAM_SECTIONS.map((s) => sectionProperties(s, h).I);
    expect(props("ibeam").I).toBe(Math.max(...I));
    expect(props("box").I).toBeGreaterThan(props("square").I);
  });
});

describe("bend curve", () => {
  test("stiffness is 48 E I / L^3", () => {
    const m = materialByName("mild steel");
    const c = bendCurve(m, props("square"), L);
    const k = (48 * m.E * 1e9 * props("square").I) / L ** 3;
    close(c.load(1e-5) / 1e-5, k, 1e-6);
  });

  test("a brittle beam snaps when the bending stress reaches its tensile strength", () => {
    const m = materialByName("glass");
    const p = props("square");
    const c = bendCurve(m, p, L);
    close(c.breakLoad!, (4 * m.uts * 1e6 * p.I) / (p.c * L), 1e-6);
  });

  test("a ductile beam first yields at M = yield I / c and levels off at the plastic collapse load", () => {
    const m = materialByName("mild steel");
    const p = props("square");
    const c = bendCurve(m, p, L);
    close(c.yieldLoad, (4 * m.yield * 1e6 * p.I) / (p.c * L), 1e-6);
    close(c.load(c.end), (4 * m.yield * 1e6 * p.Zp) / L, 0.02);
    expect(c.breakLoad).toBeNull();
  });
});

describe("bend bench readings", () => {
  test.each(BENCH_MATERIALS.map((m) => [m.name]))("%s reads its theory values on a square bar", (name) => {
    const m = materialByName(name);
    const p = props("square");
    const c = bendCurve(m, p, L);
    const r = run(name, "square");
    close(r.stiffness, (48 * m.E * 1e9 * p.I) / L ** 3 / 1000, 0.03, `${name} stiffness`);
    const peak = c.breakLoad ?? c.load(c.end);
    close(r.maxLoad, peak, 0.02, `${name} max load`);
    close(r.safetyFactor, peak / 100, 0.02, `${name} safety factor`);
  });

  test("same steel, same amount: on edge stiffer than square, square stiffer than flat; I-beam stiffest", () => {
    const k = (id: string) => run("mild steel", id).stiffness!;
    expect(k("edge")).toBeGreaterThan(k("square"));
    expect(k("square")).toBeGreaterThan(k("flat"));
    expect(k("ibeam")).toBeGreaterThan(k("edge"));
  });

  test("the safety factor is the failure load over the working load", () => {
    const a = run("oak", "square", 100).safetyFactor!, b = run("oak", "square", 1000).safetyFactor!;
    close(a / b, 10, 1e-6);
  });

  test("the bench knows its section and working load", () => {
    const exp = bendTest({ materialId: materialByName("oak").id, section: section("ibeam"), workingLoad: 500 }) as BendExperiment;
    expect(exp.bend.section.id).toBe("ibeam");
    expect(exp.bend.workingLoad).toBe(500);
    close(exp.bend.I, props("ibeam").I, 1e-9);
  });
});

describe("the voxels", () => {
  test("a glass beam snaps in two at mid-span", () => {
    const exp = bendTest({ materialId: materialByName("glass").id, section: section("square"), workingLoad: 100 });
    wet(exp);
    expect(findIslands(exp.lattice).length).toBe(2);
  }, 60000);

  test("a steel beam bends and stays in one piece", () => {
    const exp = bendTest({ materialId: materialByName("mild steel").id, section: section("square"), workingLoad: 100 });
    wet(exp);
    expect(findIslands(exp.lattice).length).toBe(1);
  }, 60000);
});
