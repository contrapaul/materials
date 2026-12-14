import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { hardnessTest, impactTest, pressTest, tensileTest, type Experiment, type Sample } from "../../src/sim/experiments";
import { findIslands } from "../../src/sim/islands";
import { BENCH_MATERIALS, materialByName, type Material } from "../../src/sim/materials";
import { compressCurve, hardnessCurve, impactCurve, tensileCurve } from "../../src/sim/curves";
import { measuresOf, offsetYield } from "../../src/training/measures";

// The mechanical benches read their numbers from each material's curve
// (src/sim/curves.ts), not from the lattice: the lattice only shows the
// specimen moving and breaking. So every bench material must read back its
// own table values, and the rankings a student can find must be the real
// ones.

/** Steps a rig the way the bench does (small batches on the elastic part,
 *  then full ones), without the solver: the readings do not need it. */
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

/** The same, with the CPU solver moving the lattice. */
function wet(exp: Experiment): Sample[] {
  const solver = new CpuSolver(exp.lattice);
  const out: Sample[] = [];
  let k = 0;
  while (!exp.done) {
    solver.step(exp.next());
    if (++k % 50 === 0) out.push(exp.read(exp.lattice.out));
  }
  out.push(exp.read(exp.lattice.out));
  return out;
}

const within = (v: number | undefined, target: number, band: number, label: string) => {
  expect(v, label).toBeDefined();
  expect(Math.abs(v! - target) / target, `${label}: ${v} against ${target}`).toBeLessThan(band);
};

const tensile = (m: Material) => {
  const exp = tensileTest({ materialId: m.id, width: 5, length: 24 });
  return measuresOf(exp, dry(exp));
};
const press = (m: Material) => {
  const exp = pressTest({ materialId: m.id, size: [10, 10, 10] });
  return measuresOf(exp, dry(exp));
};
const impact = (m: Material) => {
  const exp = impactTest({ materialId: m.id });
  return measuresOf(exp, dry(exp));
};
const hardness = (m: Material) => {
  const exp = hardnessTest({ materialId: m.id });
  return measuresOf(exp, dry(exp));
};
const byName = (name: string) => materialByName(name);

describe("curves", () => {
  test("a ductile tensile curve: elastic, yield, peak at the UTS, break at the elongation", () => {
    const m = byName("mild steel");
    const c = tensileCurve(m);
    const ey = m.yield / (m.E * 1e3);
    expect(c.stress(ey / 2)).toBeCloseTo(m.yield / 2, 6);
    const samples = Array.from({ length: 3000 }, (_, i) => ({ strain: i * 1e-4, stress: c.stress(i * 1e-4) }));
    expect(offsetYield(samples)).toBeCloseTo(m.yield, -1);
    let peak = 0;
    for (let e = 0; e < c.breakStrain; e += 1e-4) peak = Math.max(peak, c.stress(e));
    expect(peak).toBeCloseTo(m.uts, 0);
    expect(c.breakStrain).toBeCloseTo(ey + m.elongation, 4);
    expect(c.stress(c.breakStrain + 1e-6)).toBe(0);
  });

  test("a brittle tensile curve is a straight line to the UTS, then nothing", () => {
    const m = byName("glass");
    const c = tensileCurve(m);
    expect(c.breakStrain).toBeCloseTo(m.uts / (m.E * 1e3), 9);
    expect(c.stress(c.breakStrain * 0.999)).toBeCloseTo(m.uts * 0.999, 3);
    expect(c.stress(c.breakStrain * 1.001)).toBe(0);
  });

  test("brittle blocks crush at their compressive strength; ductile ones keep squashing", () => {
    const glass = compressCurve(byName("glass"));
    expect(glass.crushStrain).toBeCloseTo(1000 / 70e3, 9);
    expect(glass.stress(glass.crushStrain! * 2)).toBe(0);
    const steel = compressCurve(byName("mild steel"));
    expect(steel.crushStrain).toBeNull();
    expect(steel.stress(0.3)).toBeGreaterThan(250);
  });

  test("the area under every impact curve is the table energy", () => {
    for (const m of BENCH_MATERIALS) {
      const c = impactCurve(m, { span: 0.04, width: 0.01, ligament: 0.0075 });
      let a = 0;
      const n = 20000;
      for (let i = 0; i < n; i++) {
        const x0 = (c.end * i) / n, x1 = (c.end * (i + 1)) / n;
        a += 0.5 * (c.load(x0) + c.load(x1)) * (x1 - x0);
      }
      within(a, m.impact!, 0.01, m.name);
    }
  });

  test("hardness levels off at the table value", () => {
    const c = hardnessCurve(byName("mild steel"), 0.0004);
    expect(c.pressure(0.0004) / 9.80665).toBeCloseTo(130, 6);
  });
});

describe("every bench material reads back its table values", () => {
  test.each(BENCH_MATERIALS.map((m) => [m.name, m] as const))("%s", (_name, m) => {
    const t = tensile(m);
    within(t.E, m.E, 0.03, `${m.name} E`);
    within(t.uts, m.uts, 0.02, `${m.name} UTS`);
    within(t.elongation, 100 * (m.elongation === 0 ? m.uts / (m.E * 1e3) : m.yield / (m.E * 1e3) + m.elongation), 0.03, `${m.name} elongation`);
    if (m.elongation > 0) within(t.yield, m.yield, 0.05, `${m.name} yield`);
    else expect(t.yield, `${m.name} yield`).toBeUndefined();
    // A block that would only yield beyond the press's 40% squash (rubber)
    // springs back and reads no compressive strength.
    if (m.compressiveBrittle || m.compressive / (m.E * 1e3) < 0.4) within(press(m).compressive, m.compressive, 0.03, `${m.name} compressive`);
    else expect(press(m).compressive, `${m.name} compressive`).toBeUndefined();
    within(impact(m).toughness, m.impact!, 0.03, `${m.name} impact`);
    within(hardness(m).hardness, m.hardness!, 0.02, `${m.name} hardness`);
  });
});

describe("rankings a student can find are the real ones", () => {
  const E = (n: string) => tensile(byName(n)).E!;
  const brk = (n: string) => tensile(byName(n)).elongation!;
  const hv = (n: string) => hardness(byName(n)).hardness!;
  const J = (n: string) => impact(byName(n)).toughness!;

  test("glass is about as stiff as aluminium; concrete less; steel three times both", () => {
    within(E("glass"), E("aluminium"), 0.05, "glass against aluminium");
    expect(E("concrete")).toBeLessThan(E("aluminium"));
    expect(E("mild steel")).toBeGreaterThan(2.5 * E("aluminium"));
  });

  test("ductility: copper and stainless stretch furthest, titanium and aluminium much less", () => {
    expect(brk("copper")).toBeGreaterThan(2 * brk("titanium"));
    expect(brk("stainless steel")).toBeGreaterThan(2 * brk("aluminium"));
  });

  test("hardness: alumina, granite, glass, steel, aluminium, copper, acrylic, oak", () => {
    const v = ["alumina ceramic", "granite", "glass", "mild steel", "aluminium", "copper", "acrylic", "oak"].map(hv);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThan(v[i - 1]!);
  });

  test("toughness: stainless, steel, then oak; polycarbonate far tougher than acrylic; glass and concrete least", () => {
    expect(J("stainless steel")).toBeGreaterThan(J("mild steel"));
    expect(J("mild steel")).toBeGreaterThan(10 * J("oak"));
    expect(J("oak")).toBeGreaterThan(10 * J("glass"));
    expect(J("polycarbonate")).toBeGreaterThan(10 * J("acrylic"));
    expect(J("concrete")).toBeLessThanOrEqual(J("glass"));
  });
});

describe("the voxels break where the curve does", () => {
  test("a steel bar is in two pieces once the curve has broken", () => {
    const exp = tensileTest({ materialId: byName("mild steel").id, width: 3, length: 10 });
    const s = wet(exp);
    expect(s.at(-1)!.stress).toBe(0);
    expect(findIslands(exp.lattice).length).toBe(2);
  }, 60000);

  test("a glass bar snaps in two", () => {
    const exp = tensileTest({ materialId: byName("glass").id, width: 3, length: 10 });
    wet(exp);
    expect(findIslands(exp.lattice).length).toBe(2);
  }, 60000);

  test("a glass impact bar splits at the notch", () => {
    const exp = impactTest({ materialId: byName("glass").id });
    wet(exp);
    const pieces = findIslands(exp.lattice);
    expect(pieces.length).toBe(2);
    expect(Math.abs(pieces[0]!.nodes.length - pieces[1]!.nodes.length)).toBeLessThanOrEqual(16);
  }, 60000);

  test("a concrete block crumbles in the press", () => {
    const exp = pressTest({ materialId: byName("concrete").id, size: [6, 6, 6] });
    wet(exp);
    expect(findIslands(exp.lattice).length).toBeGreaterThan(4);
  }, 60000);

  test("a steel block squashes in the press without coming apart", () => {
    const exp = pressTest({ materialId: byName("mild steel").id, size: [4, 4, 4] });
    wet(exp);
    expect(findIslands(exp.lattice).length).toBe(1);
  }, 60000);
});
