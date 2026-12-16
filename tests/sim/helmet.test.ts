import { describe, expect, it } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { HELMET, helmetGrid, helmetTest, type HelmetExperiment, type HelmetOptions } from "../../src/sim/helmet";
import { boxGrid, buildLattice } from "../../src/sim/lattice";
import { BENCH_MATERIALS, materialByName } from "../../src/sim/materials";
import { defaultParams } from "../../src/sim/params";
import { measuresOf } from "../../src/training/measures";

// The helmet scene reads the lattice's own bonds, so these run the solver.
// A small head (6 voxels) has a ninth of the real one's contact area, so it
// falls a ninth of the height: each run takes seconds.
const RADIUS = 6, HEIGHT = 1.5 / 9;
const id = (name: string) => materialByName(name).id;

const samplesOf = new Map<HelmetExperiment, { strain: number; stress: number }[]>();
function drop(o: Partial<HelmetOptions> & { liner: string }): HelmetExperiment {
  const exp = helmetTest({ materialId: id("ABS"), thickness: 5, height: HEIGHT, radius: RADIUS, ...o });
  const solver = new CpuSolver(exp.lattice);
  const samples = [];
  for (let k = 0; !exp.done && k < 1000; k++) {
    for (let i = 0; i < 25 && !exp.done; i++) solver.step(exp.next());
    samples.push(exp.read(exp.lattice.out));
  }
  expect(exp.done).toBe(true);
  samplesOf.set(exp, samples);
  return exp;
}

// Several tests read the same good helmet: run it once.
let good: HelmetExperiment | null = null;
const goodHelmet = () => (good ??= drop({ liner: "helmet foam" }));

describe("helmet shape", () => {
  it("a shell outside, the liner inside, nothing where the head goes, crown on the anvil", () => {
    const g = helmetGrid(1, 2, 5);
    const c = (g.nx - 1) / 2;
    const at = (x: number, y: number, z: number) => g.cells[x + g.nx * (y + g.ny * z)];
    expect(at(c, 0, c)).toBe(1);
    for (let y = 1; y <= 5; y++) expect(at(c, y, c)).toBe(2);
    expect(at(c, 6, c)).toBe(0);
    expect(at(c, c, c)).toBe(0);
    for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) expect(at(x, y, c)).toBe(at(g.nx - 1 - x, y, c));
  });

  it("the biggest helmet fits the voxel budget, and every liner is a material", () => {
    const most = Math.max(...HELMET.thicknesses);
    for (const liner of HELMET.liners) expect(() => helmetTest({ materialId: id("ABS"), liner, thickness: most, height: 1 })).not.toThrow();
    expect(BENCH_MATERIALS.some((m) => m.name === "helmet foam")).toBe(false);
  });
});

describe("helmet drop", () => {
  it("a foam liner cuts the peak to well under a bare head's; oak hardly helps", () => {
    const foam = goodHelmet(), oak = drop({ liner: "oak" });
    expect(foam.helmet.peak).toBeLessThan(0.7 * foam.helmet.bare);
    expect(oak.helmet.peak).toBeGreaterThan(0.85 * oak.helmet.bare);
    expect(foam.helmet.stopping).toBeGreaterThan(3 * oak.helmet.stopping);
    // No helmet does much worse than none: the head gives a little too.
    expect(oak.helmet.peak).toBeLessThanOrEqual(oak.helmet.bare + 1e-6);
    const m = measuresOf(foam, samplesOf.get(foam)!);
    expect(m.peak).toBeCloseTo(foam.helmet.peak, 6);
    expect(m.mass).toBeCloseTo(foam.helmet.mass, 6);
  }, 120000);

  it("packaging foam is too soft: it crushes flat and the head hits the anvil", () => {
    const soft = drop({ liner: "polystyrene foam" }), right = goodHelmet();
    expect(soft.helmet.bottomed).toBe(true);
    expect(right.helmet.bottomed).toBe(false);
    expect(soft.helmet.peak).toBeGreaterThan(right.helmet.peak);
  }, 120000);

  it("the push on the head over the stopping distance takes up the energy of the fall", () => {
    const exp = goodHelmet();
    const s = samplesOf.get(exp)!;
    let work = 0;
    for (let i = 1; i < s.length; i++) work += s[i]!.stress * HELMET.head.mass * 9.81 * (s[i]!.strain - s[i - 1]!.strain) / 1000;
    const inHead = (exp.helmet.peak * HELMET.head.mass * 9.81) ** 2 / (2 * HELMET.head.stiffness);
    expect((work + inHead) / exp.helmet.energy).toBeGreaterThan(0.9);
    expect((work + inHead) / exp.helmet.energy).toBeLessThan(1.15);
  }, 120000);
});

describe("a joint between two materials", () => {
  // A glass plate glued to foam, stood on the floor and pressed lightly.
  const pressed = () => {
    const g = boxGrid(6, 6, 6, id("helmet foam"));
    for (let z = 0; z < 6; z++) for (let x = 0; x < 6; x++) g.cells[x + 6 * (5 + 6 * z)] = id("glass");
    const L = buildLattice(g, 0.005);
    const p = defaultParams();
    p.floorY = -0.5; p.platenY = 5.5;
    const s = new CpuSolver(L);
    for (let i = 0; i < 300; i++) { p.platenY -= 0.0005; s.step(p); }
    let broken = 0;
    for (let i = 0; i < L.n; i++) if (L.state[i * 12 + 3]! > 0) broken++;
    return broken;
  };
  it("a stiff material stays stuck to a soft one under a light load", () => {
    expect(pressed()).toBe(0);
  });
});
