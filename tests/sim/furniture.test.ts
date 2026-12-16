import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { CHAIR_DESIGNS, chairGrid, FURNITURE, furnitureTest, jointOf, type FurnitureExperiment, type FurnitureState } from "../../src/sim/furniture";
import { materialByName } from "../../src/sim/materials";
import { measuresOf } from "../../src/training/measures";

// The furniture scene reads the lattice's own bonds, so these run the solver.
const id = (name: string) => materialByName(name).id;
const at = (list: readonly { id: string }[], name: string) => list.findIndex((x) => x.id === name);

interface Sitting { material?: string; design?: string; joint?: string; move?: string; load?: number; thickness?: number }
function sit(o: Sitting): FurnitureExperiment {
  return furnitureTest({
    materialId: id(o.material ?? "oak"), design: at(CHAIR_DESIGNS, o.design ?? "chair"), thickness: o.thickness ?? 2,
    joint: at(FURNITURE.joints, o.joint ?? "dowel"), move: at(FURNITURE.moves, o.move ?? "back"),
    load: o.load ?? 75, rising: o.load === undefined,
  });
}
const runs = new Map<string, FurnitureExperiment>();
/** Runs a chair once, however many tests read it. No load: rising. */
function run(o: Sitting): FurnitureState {
  const key = JSON.stringify(o);
  let exp = runs.get(key);
  if (!exp) {
    exp = sit(o);
    const solver = new CpuSolver(exp.lattice);
    for (let k = 0; !exp.done && k < 3000; k++) {
      for (let i = 0; i < 100 && !exp.done; i++) solver.step(exp.next());
      exp.read(exp.lattice.out);
    }
    expect(exp.done).toBe(true);
    runs.set(key, exp);
  }
  return exp.furniture;
}

describe("chair shape", () => {
  const J = 60;
  it("every design has joints, stands on the floor and is the same on both sides", () => {
    for (const d of CHAIR_DESIGNS) for (const t of FURNITURE.thicknesses) {
      const g = chairGrid(d, t, 1, J);
      const cell = (x: number, y: number, z: number) => g.cells[x + g.nx * (y + g.ny * z)];
      let joints = 0, feet = 0;
      for (let z = 0; z < g.nz; z++) for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) {
        expect(cell(x, y, z)).toBe(cell(g.nx - 1 - x, y, z));
        if (cell(x, y, z) === J) joints++;
        if (y === 0 && cell(x, y, z)) feet++;
      }
      expect(joints).toBeGreaterThan(0);
      expect(feet).toBeGreaterThan(0);
    }
  });

  it("a joint is as stiff as its material, weaker, and does not stretch", () => {
    const oak = materialByName("oak"), j = jointOf(oak, 0.1);
    expect(j.E).toBe(oak.E);
    expect(j.uts).toBeCloseTo(0.1 * oak.uts, 6);
    expect(jointOf(materialByName("mild steel"), 0.1).elongation).toBe(0);
  });
});

describe("sitting on it", () => {
  it("leaning 600 kg back moves the seat about as far as bending legs should", () => {
    // Four oak legs held at both ends, bent sideways: F L^3 / (12 E I). The
    // seat and joints give too, so the chair moves more, but not far more.
    const L = FURNITURE.size.seat * FURNITURE.h, t = 2 * FURNITURE.h;
    const F = (600 * 9.81 * Math.sin((20 * Math.PI) / 180)) / 4;
    const hand = (F * L ** 3) / ((12 * 12e9 * t ** 4) / 12) * 1000;
    const s = run({ load: 600 });
    expect(s.result).toBe("held");
    expect(s.moved).toBeGreaterThan(hand);
    expect(s.moved).toBeLessThan(4 * hand);
  }, 120000);

  it("the same chair, only glued, collapses under that load", () => {
    expect(run({ joint: "butt", load: 600 }).result).toBe("collapsed");
  }, 120000);

  it("a foam chair collapses under an adult", () => {
    expect(run({ material: "polystyrene foam", joint: "one", load: 75 }).result).toBe("collapsed");
  }, 60000);
});

describe("rising until it breaks", () => {
  // The same rule from a later start: the first doublings only take time.
  const start = FURNITURE.rising.start;
  beforeAll(() => { FURNITURE.rising.start = 50; });
  afterAll(() => { FURNITURE.rising.start = start; });

  it("breaks, reports the load, and rails between the legs raise it", () => {
    const plain = run({}), rails = run({ design: "rails" });
    expect(plain.result).toBe("collapsed");
    expect(plain.load).toBeGreaterThan(600);
    expect(rails.load).toBeGreaterThan(1.1 * plain.load);
    const m = measuresOf(runs.get("{}")!, []);
    expect(m.breakLoad).toBeCloseTo(plain.load, 6);
    expect(m.loadPerKg).toBeCloseTo(plain.load / plain.mass, 6);
  }, 300000);
});
