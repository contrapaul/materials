import { describe, expect, it } from "vitest";
import { formatResistance, heatReadoutRows, surfaceTemperature, meltPoint, layerIndex } from "../../src/bench/readouts";
import type { Experiment } from "../../src/sim/experiments";
import { type Lattice, STATE_STRIDE, MAT_STRIDE, SLOT_COUNT } from "../../src/sim/lattice";

// Minimal lattice: nodes laid along the y axis, neighbours in a chain.
interface FakeOpts { melt?: number | null; temps?: number[]; tags?: number[]; conduction?: number; cells?: [number, number, number][] }
function fakeLattice(opts: FakeOpts = {}): Lattice {
  const n = (opts.temps ?? opts.cells?.map(() => 20) ?? [20]).length;
  const nodeU = new Uint32Array(n * 4);
  const state = new Float32Array(n * STATE_STRIDE);
  const cell = new Int32Array(n * 3);
  const nbr = new Int32Array(n * SLOT_COUNT).fill(-1);
  for (let i = 0; i < n; i++) {
    // Material id 2 (aluminium), group 0, bond count 1, heat tag.
    nodeU[i * 4] = 2;
    nodeU[i * 4 + 3] = opts.tags?.[i] ?? 0;
    state[i * STATE_STRIDE + 9] = opts.temps?.[i] ?? 20;
    const c = opts.cells?.[i] ?? [0, i, 0] as [number, number, number];
    cell[i * 3] = c[0]; cell[i * 3 + 1] = c[1]; cell[i * 3 + 2] = c[2];
    if (i > 0) { nbr[i * SLOT_COUNT] = i - 1; nbr[(i - 1) * SLOT_COUNT] = i; }
  }
  const mats = new Float32Array(MAT_STRIDE * 12);
  const melt = opts.melt === undefined ? 660 : (opts.melt === null ? 1e9 : opts.melt);
  mats[2 * MAT_STRIDE + 9] = melt;
  mats[2 * MAT_STRIDE + 10] = opts.conduction ?? 10;
  return {
    n, h: 0.005, dt: 0.001, state, nbr, plastic: new Float32Array(n * 6),
    nodeU, nodeF: new Float32Array(n * 4), mats, out: new Float32Array(n * 4), cell,
  } as unknown as Lattice;
}

function fakeExperiment(lattice: Lattice, specimen: Partial<{ area: number; volume: number; length: number }> = {}, done = false): Experiment {
  return {
    kind: "furnace",
    lattice,
    specimen: { area: 0.0004, volume: lattice.n * 0.005 ** 3, length: 0.1, ...specimen },
    next: () => ({}),
    read: () => ({ strain: 0, stress: 0 }),
    done,
  } as unknown as Experiment;
}

function get(rows: [string, string][], label: string): string | undefined {
  return rows.find(([k]) => k === label)?.[1];
}

describe("formatResistance", () => {
  it("scales with the right prefix", () => {
    expect(formatResistance(0.0005)).toBe("500 uohm");
    expect(formatResistance(0.5)).toBe("500 mohm");
    expect(formatResistance(250)).toBe("250 ohm");
    expect(formatResistance(4200)).toBe("4.2 kohm");
    expect(formatResistance(3.4e7)).toBe("34 Mohm");
  });
});

describe("surfaceTemperature / meltPoint / layerIndex", () => {
  it("returns the highest node temperature", () => {
    expect(surfaceTemperature(fakeLattice({ temps: [10, 50, 30] }))).toBe(50);
  });
  it("reads the melt from the material table, null for no-melt materials", () => {
    expect(meltPoint(fakeLattice({ melt: 660 }))).toBe(660);
    expect(meltPoint(fakeLattice({ melt: null }))).toBeNull();
  });
  it("picks the row at a fraction of the bar", () => {
    expect(layerIndex(21, 0.25)).toBe(5);
    expect(layerIndex(21, 0.5)).toBe(10);
    expect(layerIndex(21, 0.75)).toBe(15);
  });
});

describe("furnace readouts", () => {
  it("shows furnace temperature, surface, melted and time", () => {
    const lat = fakeLattice({ temps: [20, 700, 20, 660] });
    const exp = fakeExperiment(lat);
    const rows = heatReadoutRows({
      kind: "furnace", samples: [{ strain: 180, stress: 620 }], area: 0.0004, volume: 0.001, done: false, solver: "CPU", furnaceT: 800,
    }, exp);
    expect(get(rows, "Furnace temperature")).toBe("800 C");
    expect(get(rows, "Surface temperature")).toBe("700 C");
    expect(get(rows, "Core temperature")).toBe("620 C");
    expect(get(rows, "Melting point")).toBe("660 C");
    expect(get(rows, "Melted")).toBe("50%");
    expect(get(rows, "Time")).toBe("3 min");
    expect(get(rows, "Status")).toBe("melting");
  });
  it("shows none for materials that do not melt, and heating while never melted", () => {
    const lat = fakeLattice({ melt: null, temps: [20, 30, 40] });
    const exp = fakeExperiment(lat);
    const rows = heatReadoutRows({
      kind: "furnace", samples: [], area: 0, volume: 0.001, done: false, solver: "CPU", furnaceT: 300,
    }, exp);
    expect(get(rows, "Melting point")).toBe("none");
    expect(get(rows, "Melted")).toBe("0%");
    expect(get(rows, "Status")).toBe("heating");
  });
  it("reports done as steady before melting", () => {
    const lat = fakeLattice({ temps: [20, 20] });
    const exp = fakeExperiment(lat, {}, true);
    const rows = heatReadoutRows({
      kind: "furnace", samples: [{ strain: 5, stress: 40 }], area: 0, volume: 0.001, done: true, solver: "CPU", furnaceT: 300,
    }, exp);
    expect(get(rows, "Status")).toBe("steady");
  });
});

describe("expansion readouts", () => {
  it("reports rise, growth and measured expansion", () => {
    const lat = fakeLattice({ temps: [80, 80, 80] });
    const exp = fakeExperiment(lat, { length: 0.1 });
    const rows = heatReadoutRows({
      kind: "expansion", samples: [{ strain: 60, stress: 1.6 }], area: 0.0004, volume: 0.001, done: false, solver: "CPU",
    }, exp);
    expect(get(rows, "Bath temperature")).toBe("100 C");
    expect(get(rows, "Bar temperature rise")).toBe("60 K");
    expect(get(rows, "Growth")).toBe("1.6 mm");
    // 1.6 mm over 0.1 m over 60 K -> 2.667e-4 /K? No: (1.6e-3/0.1)/60 * 1e6
    expect(get(rows, "Measured expansion")).toBe("270 x 10^-6 /K");
    expect(get(rows, "Status")).toBe("warming");
  });
});

describe("hotplate readouts", () => {
  it("reports thermometers, flows and conductivity once done", () => {
    const lat = fakeLattice({ temps: [100, 80, 40, 20], tags: [1, 0, 0, 2], cells: [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 3, 0]] });
    const exp = fakeExperiment(lat, { length: 0.1 }, true);
    const rows = heatReadoutRows({
      kind: "hotplate", samples: [{ strain: 12, stress: 86 }], area: 0.0004, volume: 0.001, done: true, solver: "CPU",
    }, exp);
    // 4 nodes along y: 1/4 -> row 1 (round(0.75)), 1/2 -> 2 (round(1.5)=2), 3/4 -> 3 (round(2.25)=2)
    expect(get(rows, "Thermometer 1/4")).toBe("80 C");
    expect(get(rows, "Thermometer 1/2")).toBe("40 C");
    expect(get(rows, "Thermometer 3/4")).toBe("40 C");
    // heat injected at node 0 (tag 1, 100 C) into node 1 (80 C): 10 W/mK * 0.005 m * 20 K = 1 W
    expect(get(rows, "Heat flow in")).toBe("1 W");
    // heat leaving node 3 (tag 2, 20 C) into node 2 (40 C): out = 1 W
    expect(get(rows, "Heat flow out")).toBe("1 W");
    // measured conductivity: q out * L / (A * dT): 1 * 0.1 / (0.0004 * 80) = 3.125
    expect(get(rows, "Measured conductivity")).toBe("3.1 W/(m K)");
  });
});

describe("multimeter readouts", () => {
  it("reports resistance, length, area and resistivity", () => {
    const lat = fakeLattice({});
    const exp = fakeExperiment(lat, { area: 0.0004, length: 0.1 }, true);
    const rows = heatReadoutRows({
      kind: "multimeter", samples: [{ strain: 0, stress: 1e5 }], area: 0.0004, volume: 0.001, done: true, solver: "CPU",
    }, exp);
    expect(get(rows, "Resistance")).toBe("100 kohm");
    expect(get(rows, "Length")).toBe("10 cm");
    expect(get(rows, "Area")).toBe("4 cm2");
    expect(get(rows, "Resistivity")).toBe("4.0e+2 ohm m");
  });
  it("shows OL when over range", () => {
    const lat = fakeLattice({});
    const exp = fakeExperiment(lat, { area: 0.0004, length: 0.1 }, true);
    const rows = heatReadoutRows({
      kind: "multimeter", samples: [{ strain: 0, stress: 1e9 }], area: 0.0004, volume: 0.001, done: true, solver: "CPU",
    }, exp);
    expect(get(rows, "Resistance")).toBe("OL");
    expect(get(rows, "Resistivity")).toBe("-");
  });
});
