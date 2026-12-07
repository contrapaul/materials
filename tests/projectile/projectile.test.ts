import { describe, expect, it } from "vitest";
import { readoutRows, projectileReadoutRows, type ReadoutInput } from "../../src/bench/readouts";
import {
  PROJECTILE_BALLS, DEFAULT_PROJECTILE_BALL,
  PROJECTILE_SPEEDS, DEFAULT_PROJECTILE_SPEED,
} from "../../src/bench/options";
import type { ProjectileExperiment, ProjectileState } from "../../src/sim/experiments";

function get(rows: [string, string][], label: string): string | undefined {
  return rows.find(([k]) => k === label)?.[1];
}

function input(kind: ReadoutInput["kind"], extra: Partial<ReadoutInput> = {}): ReadoutInput {
  return { kind, samples: [], area: 0.0016, volume: 0.0000032, done: false, solver: "CPU", ...extra };
}

/** A fake experiment carrying only the projectile state the readout reads. */
function fakeExp(p: Partial<ProjectileState>): ProjectileExperiment {
  const state: ProjectileState = {
    energy: 3.55, energyLeft: 0, result: "held", dent: 0, exitSpeed: 0,
    ball: [20, 5, 20, 6], ...p,
  };
  return { projectile: state } as unknown as ProjectileExperiment;
}

describe("projectile option tables", () => {
  it("has three steel balls with radius and mass, default 12 mm", () => {
    expect(PROJECTILE_BALLS).toHaveLength(3);
    expect(PROJECTILE_BALLS.map((b) => b.radius)).toEqual([3, 6, 10]);
    for (const b of PROJECTILE_BALLS) expect(b.mass).toBeGreaterThan(0);
    expect(PROJECTILE_BALLS[DEFAULT_PROJECTILE_BALL]!.label).toBe("12 mm steel ball");
  });

  it("lists speeds in m/s ascending, default 10", () => {
    expect([...PROJECTILE_SPEEDS]).toEqual([5, 10, 20, 50, 100]);
    expect(PROJECTILE_SPEEDS.includes(DEFAULT_PROJECTILE_SPEED)).toBe(true);
  });
});

describe("projectile readout rows", () => {
  it("reports energy absorbed, dent, went through and status for a held run", () => {
    const exp = fakeExp({ energy: 3.55, energyLeft: 0.55, result: "held", dent: 1.13 });
    const rows = readoutRows(input("projectile"), exp);
    expect(get(rows, "Energy absorbed")).toBe("3 J"); // 3.55-0.55=3.00, 2 sig figs
    expect(get(rows, "Dent depth")).toBe("1.1 mm");
    expect(get(rows, "Went through")).toBe("no");
    expect(get(rows, "Exit speed")).toBe("-");
    expect(get(rows, "Status")).toBe("held");
  });

  it("reports exit speed and went through for a perforated run", () => {
    const exp = fakeExp({ energy: 3550, energyLeft: 1260, result: "through", dent: 12.6, exitSpeed: 18.8 });
    const rows = readoutRows(input("projectile"), exp);
    expect(get(rows, "Energy absorbed")).toBe("2,300 J"); // 3550-1260=2290 -> 2 sig figs
    expect(get(rows, "Went through")).toBe("yes");
    expect(get(rows, "Exit speed")).toBe("19 m/s");
    expect(get(rows, "Status")).toBe("through");
  });

  it("shows a dash for dent and speed while still flying", () => {
    const rows = projectileReadoutRows(input("projectile"), fakeExp({ result: "flying", energyLeft: 3.55 }));
    expect(get(rows, "Dent depth")).toBe("-");
    expect(get(rows, "Exit speed")).toBe("-");
    expect(get(rows, "Went through")).toBe("no");
    expect(get(rows, "Status")).toBe("flying");
  });
});
