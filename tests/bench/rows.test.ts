import { describe, expect, it } from "vitest";
import { readoutRows, type ReadoutInput } from "../../src/bench/readouts";
import type { Experiment } from "../../src/sim/experiments";
import type { Sample } from "../../src/sim/experiments";

const exp = {
  kind: "impact",
  specimen: { area: 0.0002, volume: 0.001 },
  lattice: {},
  next: () => ({}),
  read: () => ({ strain: 0, stress: 0 }),
  done: false,
} as unknown as Experiment;

function rows(kind: ReadoutInput["kind"], samples: Sample[], done: boolean): [string, string][] {
  return readoutRows({ kind, samples, area: 0.0002, volume: 0.001, done, solver: "CPU" }, exp);
}

function get(rows: [string, string][], label: string): string | undefined {
  return rows.find(([k]) => k === label)?.[1];
}

describe("readoutRows", () => {
  it("tensile keeps the four tensile readouts", () => {
    const r = rows("tensile", [{ strain: 0.1, stress: 100 }], false);
    expect(get(r, "Strain")).toBe("10%");
    expect(get(r, "Stress now")).toBe("100 MPa");
    expect(get(r, "Peak stress")).toBe("100 MPa");
    expect(get(r, "Strain at break")).toBe("-");
  });
  it("press drops strain at break and stiffness, adds compressive strength", () => {
    const r = rows("press", [{ strain: 0.05, stress: 120 }], false);
    expect(get(r, "Stiffness (E)")).toBeUndefined();
    expect(get(r, "Strain at break")).toBeUndefined();
    expect(get(r, "Compressive strength")).toBeDefined();
    expect(get(r, "Peak stress")).toBe("120 MPa");
  });
  it("impact reports travel, load and energy", () => {
    const samples = [{ strain: 0, stress: 0 }, { strain: 5, stress: 3 }];
    const r = rows("impact", samples, false);
    expect(get(r, "Travel")).toBe("5 mm");
    expect(get(r, "Load now")).toBe("3 kN");
    expect(get(r, "Peak load")).toBe("3 kN");
    expect(get(r, "Energy absorbed")).toMatch(/J$/);
    expect(get(r, "Toughness")).toMatch(/kJ\/m2$/);
    expect(get(r, "Status")).toBe("running");
  });
  it("hardness reports depth, pressure now and HV", () => {
    const r = rows("hardness", [{ strain: 0.5, stress: 400 }], false);
    expect(get(r, "Depth")).toBe("0.5 mm");
    expect(get(r, "Pressure now")).toBe("400 MPa");
    expect(get(r, "Hardness")).toMatch(/HV$/);
  });
  it("scale reports mass, weight, volume, density with settling status", () => {
    // 10 N weight under 9.81 m/s2, 0.001 m3
    const r = rows("scale", [{ strain: 0.5, stress: 98.1 }], false);
    expect(get(r, "Mass")).toBe("10,000 g");
    expect(get(r, "Weight")).toBe("98 N");
    expect(get(r, "Volume")).toBe("1,000 cm3");
    expect(get(r, "Density")).toBe("10,000 kg/m3");
    expect(get(r, "Status")).toBe("settling");
    const done = rows("scale", [{ strain: 1, stress: 98.1 }], true);
    expect(get(done, "Status")).toBe("done");
  });
  it("done status appears on the ten tile and other rigs", () => {
    expect(get(rows("impact", [{ strain: 1, stress: 1 }], true), "Status")).toBe("done");
  });
});
