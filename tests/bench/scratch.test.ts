import { describe, expect, it } from "vitest";
import { readoutRows, type ReadoutInput } from "../../src/bench/readouts";
import { HARDNESS_TESTS } from "../../src/bench/options";
import { materialByName } from "../../src/sim/materials";
import { scratchTest } from "../../src/sim/scratch";

const get = (rows: [string, string][], label: string) => rows.find(([k]) => k === label)?.[1];
const input = (samples: { strain: number; stress: number }[]): ReadoutInput =>
  ({ kind: "hardness", samples, area: 1e-6, volume: 1e-9, done: false, solver: "rules" });

describe("scratch on the hardness bench", () => {
  it("offers indent first, then a scratch per load", () => {
    expect(HARDNESS_TESTS.map((t) => t.label)).toEqual(["indent", "scratch, 1 N", "scratch, 10 N", "scratch, 100 N"]);
  });

  it("reads load, slide, groove and status", () => {
    const exp = scratchTest({ materialId: materialByName("copper").id, load: 100 });
    const samples = [];
    while (!exp.done) { exp.next(); samples.push(exp.read(exp.lattice.out)); }
    const rows = readoutRows(input(samples), exp);
    expect(get(rows, "Load")).toBe("100 N");
    expect(get(rows, "Status")).toBe("done");
    expect(Number(get(rows, "Groove width")!.split(" ")[0])).toBeGreaterThan(0);
  });

  it("says when the load was too light to cut", () => {
    const exp = scratchTest({ materialId: materialByName("glass").id, load: 1 });
    while (!exp.done) exp.next();
    expect(get(readoutRows(input([]), exp), "Status")).toBe("done, no groove");
  });
});
