import { describe, expect, test } from "vitest";
import type { FinishedRun, KeyValue } from "../../src/training/notebook";
import { Notebook as Nb } from "../../src/training/notebook";
import { Training } from "../../src/training/engine";
import { checklistRows, rankStart } from "../../src/hud/checklist";
import type { Facility } from "../../src/core/types";
import training from "../../data/rooms/training.json";

class MemStore implements KeyValue {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

const room = training as unknown as Facility;

function setup() {
  const store = new MemStore();
  const nb = new Nb(store);
  const t = new Training(room, nb, store);
  return { store, nb, t };
}

function run(bench: string, subject: string, measures: Record<string, number> = {}): FinishedRun {
  const kind = room.benches.find((b) => b.id === bench)!.kind;
  return { bench, kind, subject, options: {}, measures, samples: [{ strain: 0, stress: 0 }], units: { x: "x", y: "y" } };
}

describe("checklist rows", () => {
  test("locked and open items are listed, locked first", () => {
    const { t } = setup();
    const rows = checklistRows(t);
    expect(rows.length).toBe(3);
    expect(rows[0]!.id).toBe("material-properties");
    expect(rows[0]!.open).toBe(true);
    expect(rows[0]!.locked).toBe(false);
    expect(rows[0]!.stations.map((s) => s.id)).toEqual(["weigh", "melt", "expand", "conduct", "resist"]);
    expect(rows[1]!.id).toBe("chemical");
    expect(rows[1]!.locked).toBe(true);
    expect(rows[2]!.id).toBe("mechanical");
    expect(rows[2]!.locked).toBe(true);
  });

  test("done stations and items show a tick", () => {
    const { t, nb } = setup();
    nb.add(run("scale-1", "aluminium", { density: 2700, mass: 27 }));
    t.runFinished(nb.entries[0]!);
    const rows = checklistRows(t);
    const mp = rows.find((r) => r.id === "material-properties")!;
    expect(mp.done).toBe(false);
    expect(mp.stations.find((s) => s.id === "weigh")!.passed).toBe(true);
    expect(mp.stations.find((s) => s.id === "melt")!.passed).toBe(false);
    expect(mp.stations[0]!.benchKind).toBe("scale");
  });

  test("all five material-properties stations pass: item done and chemical unlocks", () => {
    const { t, nb } = setup();
    for (const [bench, subject] of [
      ["scale-1", "aluminium"], ["furnace-1", "aluminium"],
      ["expansion-1", "aluminium"], ["hotplate-1", "aluminium"], ["multimeter-1", "aluminium"],
    ] as const) {
      nb.add(run(bench, subject, {}));
      t.runFinished(nb.entries[nb.entries.length - 1]!);
    }
    const rows = checklistRows(t);
    expect(rows.find((r) => r.id === "material-properties")!.done).toBe(true);
    expect(rows.find((r) => r.id === "chemical")!.locked).toBe(false);
  });
});

describe("rankStart", () => {
  test("never starts in the listed order", () => {
    expect(rankStart(["mild steel", "oak", "glass"])).toEqual(["glass", "mild steel", "oak"]);
    expect(rankStart(["a", "b", "c"])).toEqual(["b", "c", "a"]);
    expect(rankStart(["x"])).toEqual(["x"]);
  });
});
