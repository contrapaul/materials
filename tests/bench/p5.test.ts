import { describe, expect, it } from "vitest";
import { readoutRows, formatDays, crackedPercent, type ReadoutInput } from "../../src/bench/readouts";
import { testbedTest, dropTest, containerTest, type ContainerExperiment, type DropExperiment, type TestbedExperiment } from "../../src/sim/experiments";
import { materialByName } from "../../src/sim/materials";
import { STATE_STRIDE } from "../../src/sim/lattice";

const id = (n: string) => materialByName(n).id;

function get(rows: [string, string][], label: string): string | undefined {
  return rows.find(([k]) => k === label)?.[1];
}

function input(kind: ReadoutInput["kind"], samples: { strain: number; stress: number }[] = [], extra: Partial<ReadoutInput> = {}): ReadoutInput {
  return { kind, samples, area: 0.0001, volume: 0.001, done: false, solver: "CPU", ...extra };
}

describe("formatDays", () => {
  it("shows days under a year and years past it", () => {
    expect(formatDays(0)).toBe("0 days");
    expect(formatDays(42)).toBe("42 days");
    expect(formatDays(364.9)).toBe("365 days");
    expect(formatDays(365.25)).toBe("1 year");
    expect(formatDays(365.25 * 5)).toBe("5 years");
  });
});

describe("crackedPercent", () => {
  it("counts only free nodes (group 0) over 0.3 damage", () => {
    const exp = testbedTest({ foundation: "sand", pressure: 150, bed: [4, 2], block: 2 }) as TestbedExperiment;
    const L = exp.lattice;
    let free = 0;
    for (let i = 0; i < L.n; i++) {
      if (L.nodeU[i * 4 + 1] !== 0) continue;
      L.state[i * STATE_STRIDE + 3] = 0.5;
      free++;
    }
    expect(crackedPercent(L)).toBe(100);
    expect(free).toBeGreaterThan(0);
  });
});

describe("testbed readout rows", () => {
  it("reports foundation, pressure, settlement, status and cracked", () => {
    const exp = testbedTest({ foundation: "slab", pressure: 150, bed: [8, 4], block: 3 }) as TestbedExperiment;
    exp.testbed.result = "held";
    exp.testbed.settlement = 1.4;
    const rows = readoutRows(input("testbed", [{ strain: 10, stress: 1.4 }], { foundation: "slab" }), exp);
    expect(get(rows, "Foundation")).toBe("concrete slab on sand");
    expect(get(rows, "Building pressure")).toBe("150 kPa");
    expect(get(rows, "Settlement now")).toBe("1.4 mm");
    expect(get(rows, "Status")).toBe("held");
    expect(get(rows, "Cracked")).toMatch(/%$/);
  });

  it("shows gave way, and sank", () => {
    const exp = testbedTest({ foundation: "sand", pressure: 50, bed: [8, 4], block: 3 }) as TestbedExperiment;
    exp.testbed.gaveWay = true;
    exp.testbed.result = "loading";
    expect(get(readoutRows(input("testbed", [], { foundation: "sand" }), exp), "Status")).toBe("gave way");
    exp.testbed.gaveWay = false;
    exp.testbed.result = "sank";
    expect(get(readoutRows(input("testbed", [], { foundation: "sand" }), exp), "Status")).toBe("sank");
  });
});

describe("drop readout rows", () => {
  it("reports weight, height, energy, peak load, dent and status", () => {
    const exp = dropTest({ materialId: id("glass"), mass: 5, height: 1 }) as DropExperiment;
    exp.drop.result = "held";
    exp.drop.energyLeft = 1.5;
    const rows = readoutRows(input("drop", [{ strain: 0.8, stress: 2.3 }, { strain: 1.1, stress: 1.9 }], { dropMass: 5, dropHeight: 1 }), exp);
    expect(get(rows, "Weight")).toBe("5 kg");
    expect(get(rows, "Height")).toBe("1 m");
    expect(get(rows, "Energy")).toBe("49 J");
    expect(get(rows, "Energy left")).toBe("1.5 J");
    expect(get(rows, "Peak load")).toBe("2.3 kN");
    expect(get(rows, "Dent")).toBe("1.1 mm");
    expect(get(rows, "Status")).toBe("held");
  });

  it("shows no dent while falling and while broken", () => {
    const exp = dropTest({ materialId: id("glass"), mass: 1, height: 0.1 }) as DropExperiment;
    exp.drop.result = "falling";
    expect(get(readoutRows(input("drop", [{ strain: 0.4, stress: 1 }]), exp), "Dent")).toBe("-");
    exp.drop.result = "broke";
    expect(get(readoutRows(input("drop", [{ strain: 0.4, stress: 1 }]), exp), "Dent")).toBe("-");
  });
});

describe("container readout rows", () => {
  it("reports time, eaten, contents, holes, flow and status", () => {
    const exp = containerTest({ materialId: id("mild steel"), contents: "acid", seed: 1 }) as ContainerExperiment;
    for (let i = 0; i < 5; i++) exp.next();
    const rows = readoutRows(input("container", [{ strain: 10, stress: 0.2 }]), exp);
    expect(get(rows, "Time")).toMatch(/days|years/);
    expect(get(rows, "Wall eaten")).toMatch(/g$/);
    expect(get(rows, "Contents left")).toMatch(/ml$/);
    expect(get(rows, "Holes")).toBe("0");
    expect(get(rows, "Flow")).toBe("-");
    expect(get(rows, "Status")).toBe("holding");
  });

  it("reports leaking and empty", () => {
    const exp = containerTest({ materialId: id("aluminium"), contents: "acid", seed: 1 }) as ContainerExperiment;
    // Fast-forward by setting the contents to a low level.
    exp.container.level = 2;
    exp.container.holes = [1];
    exp.container.flow = 0.001;
    let rows = readoutRows(input("container", []), exp);
    expect(get(rows, "Status")).toBe("leaking");
    expect(get(rows, "Flow")).toMatch(/ml\/s$/);
    exp.container.level = 0;
    exp.container.flow = 0;
    rows = readoutRows(input("container", []), exp);
    expect(get(rows, "Status")).toBe("empty");
  });
});
