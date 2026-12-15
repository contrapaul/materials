import { describe, expect, test } from "vitest";
import { listRows, filterKinds, formatTime, measureText, needsText, evidenceFor } from "../../src/notebook/rows";
import type { NotebookEntry } from "../../src/training/notebook";
import type { JobNeed } from "../../src/core/types";

function entry(over: Partial<NotebookEntry> = {}): NotebookEntry {
  return {
    id: "e1",
    time: 1700000000000,
    bench: "scale-1",
    kind: "scale",
    subject: "aluminium",
    options: {},
    measures: { density: 2700, mass: 27 },
    samples: [],
    units: { x: "", y: "" },
    ...over,
  };
}

describe("list rows", () => {
  test("newest first and capped at 200", () => {
    const es = Array.from({ length: 201 }, (_, i) => entry({ id: `e${i}`, time: 1700000000000 + i }));
    const rows = listRows(es, "all");
    expect(rows.length).toBe(200);
    expect(rows[0]!.id).toBe("e200");
    expect(rows[199]!.id).toBe("e1");
  });

  test("filters by bench kind", () => {
    const es = [entry({ id: "a", kind: "scale" }), entry({ id: "b", kind: "tensile", measures: { yield: 250 } }), entry({ id: "c", kind: "scale" })];
    expect(listRows(es, "scale").map((e) => e.id)).toEqual(["c", "a"]);
    expect(listRows(es, "tensile").map((e) => e.id)).toEqual(["b"]);
    expect(filterKinds(es)).toEqual(["scale", "tensile"]);
  });
});

describe("measure text", () => {
  test("labels and units from MEASURES, in order", () => {
    expect(measureText(entry())).toBe("Density 2700 kg/m3, Mass 27 g");
  });

  test("only measures actually present", () => {
    expect(measureText(entry({ kind: "tensile", bench: "tensile-1", measures: { uts: 250 } }))).toBe("Tensile strength 250 MPa");
  });
});

describe("format time", () => {
  test("hours and minutes", () => {
    const d = new Date(1700000000000);
    expect(formatTime(1700000000000)).toBe(`${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`);
  });
});

describe("needs text", () => {
  test("at least / at most with units", () => {
    const need: JobNeed = { kind: "tensile", measure: "uts", op: ">=", value: 250 };
    expect(needsText(need)).toBe("Tensile strength (tensile bench) at least 250 MPa");
    const need2: JobNeed = { kind: "scale", measure: "density", op: "<=", value: 3000 };
    expect(needsText(need2)).toBe("Density (scale bench) at most 3000 kg/m3");
  });

  test("unitless measure", () => {
    const need: JobNeed = { kind: "testbed", measure: "held", op: ">=", value: 1 };
    expect(needsText(need)).toBe("Held (1) or sank (0) (testbed bench) at least 1");
  });
});

describe("evidence filter", () => {
  test("only entries of the picked candidate, newest first", () => {
    const es = [
      entry({ id: "a", subject: "aluminium", time: 1700000000000 }),
      entry({ id: "b", subject: "mild steel", time: 1700000001000 }),
      entry({ id: "c", subject: "aluminium", time: 1700000002000 }),
    ];
    expect(evidenceFor(es, "aluminium").map((e) => e.id)).toEqual(["c", "a"]);
    expect(evidenceFor(es, "oak")).toEqual([]);
  });

  test("with the job's needs, only runs that can back one: the right bench, with the measure", () => {
    const es = [
      entry({ id: "press", subject: "aluminium", kind: "press", measures: { compressive: 300 } }),
      entry({ id: "pull", subject: "aluminium", kind: "tensile", measures: { uts: 310 } }),
      entry({ id: "bare", subject: "aluminium", kind: "tensile", measures: {} }),
      entry({ id: "weigh", subject: "aluminium", kind: "scale", measures: { density: 2700 } }),
    ];
    const needs: JobNeed[] = [
      { kind: "tensile", measure: "uts", op: ">=", value: 250 },
      { kind: "scale", measure: "density", op: "<=", value: 3000 },
      { data: "foodContact", op: "is", value: "yes" } as JobNeed,
    ];
    expect(evidenceFor(es, "aluminium", needs).map((e) => e.id).sort()).toEqual(["pull", "weigh"]);
  });
});
