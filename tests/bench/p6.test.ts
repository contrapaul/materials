import { describe, expect, it } from "vitest";
import { stiffnessToStrain, layupStatus, layupReadoutRows, smartReadoutRows, type ReadoutInput } from "../../src/bench/readouts";
import { materialByName } from "../../src/sim/materials";
import type { SmartExperiment } from "../../src/sim/smart";

function get(rows: [string, string][], label: string): string | undefined {
  return rows.find(([k]) => k === label)?.[1];
}

function smartExp(behaviour: string, state: Record<string, unknown>): SmartExperiment {
  return {
    kind: "smart",
    lattice: {},
    specimen: { area: 0.001, volume: 0.001 },
    solverless: true,
    next: () => ({}),
    read: () => ({ strain: 0, stress: 0 }),
    done: false,
    smart: { behaviour, material: "x", choice: "y", status: "warming", time: 0, ...state },
  } as unknown as SmartExperiment;
}

function input(kind: ReadoutInput["kind"], samples = [{ strain: 0.001, stress: 100 }], extra: Partial<ReadoutInput> = {}) {
  return { kind, samples, area: 0.001, volume: 0.001, done: false, solver: "rules", ...extra } as ReadoutInput;
}

describe("stiffnessToStrain", () => {
  it("is the least-squares slope of the elastic part, through the origin", () => {
    const samples = [];
    for (let i = 1; i <= 5; i++) {
      const e = i * 0.0001; // 0.01% strain steps, all under 0.4%
      samples.push({ strain: e, stress: 1000 * e });
    }
    expect(stiffnessToStrain(samples)!).toBeCloseTo(1000, 1);
  });
  it("stops at the strain limit", () => {
    const samples = [
      { strain: 0.0005, stress: 500 },
      { strain: 0.001, stress: 1000 },
      { strain: 0.005, stress: 5000 }, // past the limit, ignored
    ];
    expect(stiffnessToStrain(samples)!).toBeCloseTo(1000000, 0);
  });
  it("is null without two samples with strain", () => {
    expect(stiffnessToStrain([])).toBeNull();
    expect(stiffnessToStrain([{ strain: 0, stress: 1 }])).toBeNull();
  });
});

describe("layupStatus", () => {
  it("is pulling at the start, broke once the load has fallen below half the peak", () => {
    const rising = [{ strain: 0, stress: 0 }, { strain: 0.001, stress: 100 }];
    expect(layupStatus(rising, false)).toBe("pulling");
    const broken = [...rising, { strain: 0.002, stress: 120 }, { strain: 0.003, stress: 50 }];
    expect(layupStatus(broken, false)).toBe("broke");
    expect(layupStatus(broken, true)).toBe("broke");
    expect(layupStatus(rising, true)).toBe("done");
  });
});

describe("layupReadoutRows", () => {
  it("reports fibre, lay-up, stress now and peak, stiffness and status", () => {
    const samples = [];
    for (let i = 1; i <= 10; i++) samples.push({ strain: i * 0.0004, stress: i * 100 });
    const rows = layupReadoutRows(input("layup", samples, { fibreId: materialByName("carbon fibre").id, layup: "0" }));
    expect(get(rows, "Fibre")).toBe("carbon fibre");
    expect(get(rows, "Lay-up")).toBe("0");
    expect(get(rows, "Stress now")).toBe("1,000 MPa");
    expect(get(rows, "Peak stress")).toBe("1,000 MPa");
    expect(get(rows, "Stiffness (E)")).toBeDefined();
    expect(get(rows, "Status")).toBeDefined();
  });
  it("shows plain epoxy for fibre id 0", () => {
    const rows = layupReadoutRows(input("layup", [], { fibreId: 0, layup: "90" }));
    expect(get(rows, "Fibre")).toBe("none (plain epoxy)");
  });
});

describe("smartReadoutRows", () => {
  it("piezo reports squeeze, stress, voltage, peak and status", () => {
    const exp = smartExp("piezo", { force: 100, stress: 500, voltage: 50, peak: 51, status: "holding", time: 1 });
    const rows = smartReadoutRows(input("smart"), exp);
    expect(get(rows, "Squeeze")).toBe("100 N");
    expect(get(rows, "Stress")).toBe("500 kPa");
    expect(get(rows, "Voltage")).toBe("50 V");
    expect(get(rows, "Peak voltage")).toBe("51 V");
    expect(get(rows, "Status")).toBe("holding");
  });
  it("shapeMemory reports temperature, bend and recovered", () => {
    const exp = smartExp("shapeMemory", { bath: 60, temperature: 55, angle: 90, recovered: 0.5, status: "heating", time: 20 });
    const rows = smartReadoutRows(input("smart"), exp);
    expect(get(rows, "Water temperature")).toBe("60 C");
    expect(get(rows, "Wire temperature")).toBe("55 C");
    expect(get(rows, "Bend")).toBe("90 degrees");
    expect(get(rows, "Recovered")).toBe("50%");
  });
  it("photochromic reports lamp, light through and time", () => {
    const exp = smartExp("photochromic", { lamp: true, light: 20, time: 45, status: "lamp on" });
    const rows = smartReadoutRows(input("smart"), exp);
    expect(get(rows, "Lamp")).toBe("on");
    expect(get(rows, "Light through")).toBe("20%");
    expect(get(rows, "Time")).toBe("45 s");
  });
  it.each(["mrFluid", "erFluid"])("%s reports field, depth, force and yield stress", (b) => {
    const exp = smartExp(b, { choice: "0.5 T", depth: 8, force: 20, stress: 40, status: "pushing", time: 2 });
    const rows = smartReadoutRows(input("smart"), exp);
    expect(get(rows, "Field")).toBe("0.5 T");
    expect(get(rows, "Depth")).toBe("8 mm");
    expect(get(rows, "Force")).toBe("20 N");
    expect(get(rows, "Yield stress")).toBe("40 kPa");
  });
  it("thermoelectric reports plate, hot side, difference, voltage and V/K once over 1 K", () => {
    const exp = smartExp("thermoelectric", { bath: 100, temperature: 80, deltaT: 60, voltage: 4, status: "warming", time: 30 });
    const rows = smartReadoutRows(input("smart"), exp);
    expect(get(rows, "Plate")).toBe("100 C");
    expect(get(rows, "Hot side")).toBe("80 C");
    expect(get(rows, "Temperature difference")).toBe("60 K");
    expect(get(rows, "Voltage")).toBe("4 V");
    expect(get(rows, "Volts per kelvin")).toBe("0.067 V/K");
    const cold = smartReadoutRows(input("smart"), smartExp("thermoelectric", { bath: 40, temperature: 20.5, deltaT: 0.5, voltage: 0, status: "warming", time: 0.5 }));
    expect(get(cold, "Volts per kelvin")).toBe("-");
  });
});
