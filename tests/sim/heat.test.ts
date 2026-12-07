import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import {
  expansionTest, furnaceTest, hotplateTest, meltedFraction, multimeterTest, stableHeatDt,
  type Experiment, type Sample,
} from "../../src/sim/experiments";
import { boxGrid, buildLattice, STATE_STRIDE } from "../../src/sim/lattice";
import { materialByName, BENCH_MATERIALS } from "../../src/sim/materials";
import { defaultParams } from "../../src/sim/params";
import { resistance } from "../../src/sim/electric";
import { expansionCoefficient, measuredConductivity, meterDisplay, meterResistance, resistivity } from "../../src/sim/results";

// P4 calibration (docs/plan/P4.md): the heat field and the multimeter
// against the table, on the CPU solver.

function run(exp: Experiment, every = 20): Sample[] {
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

const id = (name: string) => materialByName(name).id;
const within = (v: number, target: number, band: number) => {
  expect(v).toBeGreaterThan(target * (1 - band));
  expect(v).toBeLessThan(target * (1 + band));
};

describe("heat field", () => {
  test("an insulated block keeps its heat and evens out", () => {
    const lat = buildLattice(boxGrid(4, 4, 4, id("aluminium")), 0.005);
    for (let i = 0; i < lat.n; i++) lat.state[i * STATE_STRIDE + 9] = lat.cell[i * 3] === 0 ? 100 : 20;
    const sum = () => Array.from({ length: lat.n }, (_, i) => lat.state[i * STATE_STRIDE + 9]!).reduce((a, b) => a + b, 0);
    const before = sum();
    const p = defaultParams();
    p.gravity = [0, 0, 0];
    p.voxel = 0.005;
    p.heatDt = stableHeatDt(lat);
    const s = new CpuSolver(lat);
    for (let k = 0; k < 2000; k++) s.step(p);
    within(sum(), before, 1e-4);
    for (let i = 0; i < lat.n; i++) within(lat.state[i * STATE_STRIDE + 9]!, 40, 0.01);
  });

  test("no heat step, no change: the P3 rigs are untouched", () => {
    const lat = buildLattice(boxGrid(3, 3, 3, id("mild steel")), 0.005);
    const s = new CpuSolver(lat);
    for (let k = 0; k < 10; k++) s.step(defaultParams());
    for (let i = 0; i < lat.n; i++) expect(lat.state[i * STATE_STRIDE + 9]).toBe(20);
  });
});

describe("expansion", () => {
  test.each(BENCH_MATERIALS.map((m) => [m.name]))("%s within 2%% of the table", (name) => {
    const exp = expansionTest({ materialId: id(name) });
    within(expansionCoefficient(exp, run(exp))!, materialByName(name).expansion, 0.02);
    for (let i = 0; i < exp.lattice.n; i++) expect(exp.lattice.state[i * STATE_STRIDE + 3]).toBe(0);
  });
});

describe("hot plate", () => {
  test.each(BENCH_MATERIALS.map((m) => [m.name]))("%s conductivity within 5%% of the table", (name) => {
    const exp = hotplateTest({ materialId: id(name) });
    run(exp, 50);
    within(measuredConductivity(exp)!, materialByName(name).thermalConductivity, 0.05);
  });

  test("the thermometer warms fastest in copper, then aluminium, steel, glass", () => {
    const timeTo = (name: string, t: number) => {
      const s = run(hotplateTest({ materialId: id(name) }), 5);
      return s.find((x) => x.stress >= t)!.strain;
    };
    const order = ["copper", "aluminium", "mild steel", "glass"].map((n) => timeTo(n, 30));
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]!);
  });
});

describe("furnace", () => {
  const melted = (name: string, furnaceT: number) => {
    const exp = furnaceTest({ materialId: id(name), size: 4, furnaceT });
    run(exp, 50);
    return meltedFraction(exp.lattice);
  };
  test("at 800 C aluminium melts and copper and steel do not", () => {
    expect(melted("aluminium", 800)).toBe(1);
    expect(melted("copper", 800)).toBe(0);
    expect(melted("mild steel", 800)).toBe(0);
  });
  test("at 1200 C copper melts and steel does not; at 1600 C steel melts", () => {
    expect(melted("copper", 1200)).toBe(1);
    expect(melted("mild steel", 1200)).toBe(0);
    expect(melted("mild steel", 1600)).toBe(1);
  });
  test("materials with no melting point never melt", () => {
    for (const name of ["concrete", "oak", "rubber"]) expect(melted(name, 1600)).toBe(0);
  });
  test("a melted block has lost its bonds", () => {
    const exp = furnaceTest({ materialId: id("aluminium"), size: 4, furnaceT: 800 });
    run(exp, 50);
    for (let i = 0; i < exp.lattice.n; i++) expect(exp.lattice.state[i * STATE_STRIDE + 3]).toBe(1);
  });
  test("the core reaches the furnace temperature", () => {
    const s = run(furnaceTest({ materialId: id("mild steel"), size: 4, furnaceT: 500 }), 50);
    within(s.at(-1)!.stress, 500, 0.01);
  });
});

describe("multimeter", () => {
  const read = (name: string, size?: [number, number, number]) => {
    const exp = multimeterTest({ materialId: id(name), size });
    exp.next();
    return { exp, R: meterResistance([exp.read(exp.lattice.out)])! };
  };
  test.each(BENCH_MATERIALS.map((m) => [m.name]))("%s resistivity within 1%% of the table", (name) => {
    const { exp, R } = read(name);
    within(resistivity(exp, R), materialByName(name).resistivity, 0.01);
  });
  test("twice the length, twice the resistance; twice the area, half", () => {
    const base = read("copper", [20, 2, 2]).R;
    within(read("copper", [40, 2, 2]).R, 2 * base, 0.01);
    within(read("copper", [20, 4, 2]).R, base / 2, 0.01);
  });
  test("metals show a reading, the rest read OL", () => {
    for (const m of BENCH_MATERIALS) {
      const shown = meterDisplay(read(m.name).R);
      const metal = m.family === "metal";
      expect(shown === null).toBe(!metal);
    }
  });
  test("a bar cut right across reads no path", () => {
    const lat = buildLattice(boxGrid(6, 2, 2, id("copper")), 0.005);
    for (let i = 0; i < lat.n; i++) {
      if (lat.cell[i * 3] !== 2) continue;
      for (let s = 0; s < 18; s++) {
        const j = lat.nbr[i * 18 + s]!;
        if (j >= 0 && lat.cell[j * 3]! > 2) { lat.nbr[i * 18 + s] = -1; lat.nbr[j * 18 + (s ^ 1)] = -1; }
      }
    }
    expect(resistance(lat, 0)).toBe(Infinity);
  });
});

describe("hot plate melting (P11)", () => {
  test("aluminium on a 1000 C plate melts down layer by layer to the cooled cap, and gives no conductivity", () => {
    const exp = hotplateTest({ materialId: id("aluminium"), length: 10, plateT: 1000 });
    run(exp, 50);
    expect(exp.done).toBe(true);
    // Every layer but the water-cooled cap (1 of 10).
    expect(meltedFraction(exp.lattice)).toBeCloseTo(0.9, 5);
    expect(measuredConductivity(exp)).toBeNull();
  });
  test("copper on a 400 C plate does not melt and still reads its conductivity", () => {
    const exp = hotplateTest({ materialId: id("copper"), length: 10, plateT: 400 });
    run(exp, 50);
    expect(meltedFraction(exp.lattice)).toBe(0);
    within(measuredConductivity(exp)!, materialByName("copper").thermalConductivity, 0.05);
  });
});
