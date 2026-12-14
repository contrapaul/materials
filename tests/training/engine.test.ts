import { describe, expect, test } from "vitest";
import type { Facility, MeasureNeed } from "../../src/core/types";
import { validateTraining } from "../../src/level/validate";
import { Training } from "../../src/training/engine";
import { downsample, MAX_ENTRIES, Notebook, type FinishedRun, type KeyValue } from "../../src/training/notebook";
import training from "../../data/rooms/training.json";

// P7: the notebook and the intern checklist, headless.

class MemStore implements KeyValue {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

const room = training as unknown as Facility;

function run(bench: string, subject: string, measures: Record<string, number> = {}): FinishedRun {
  const kind = room.benches.find((b) => b.id === bench)!.kind;
  return { bench, kind, subject, options: {}, measures, samples: [{ strain: 0, stress: 0 }], units: { x: "x", y: "y" } };
}

function setup(unlockAll = false) {
  const store = new MemStore();
  const nb = new Notebook(store);
  const t = new Training(room, nb, store, unlockAll);
  const finish = (r: FinishedRun) => t.runFinished(nb.add(r));
  return { store, nb, t, finish };
}

describe("notebook", () => {
  test("keeps entries in storage and caps them", () => {
    const store = new MemStore();
    const nb = new Notebook(store);
    for (let i = 0; i < MAX_ENTRIES + 5; i++) nb.add(run("scale-1", `m${i}`), i);
    expect(nb.entries.length).toBe(MAX_ENTRIES);
    expect(nb.entries[0]!.subject).toBe("m5");
    expect(new Notebook(store).entries.length).toBe(MAX_ENTRIES);
    nb.remove(nb.entries[0]!.id);
    expect(nb.entries.length).toBe(MAX_ENTRIES - 1);
    nb.clear();
    expect(new Notebook(store).entries).toEqual([]);
  });

  test("downsample keeps the last point and the cap", () => {
    const s = Array.from({ length: 1000 }, (_, i) => ({ strain: i, stress: i }));
    const d = downsample(s, 150);
    expect(d.length).toBe(150);
    expect(d.at(-1)!.strain).toBe(999);
  });

  test("latest finds the newest run of a subject", () => {
    const nb = new Notebook(null);
    nb.add(run("scale-1", "glass", { density: 1 }));
    nb.add(run("scale-1", "glass", { density: 2 }));
    expect(nb.latest("glass", "scale-1")!.measures.density).toBe(2);
    expect(nb.latest("glass", null, "tensile")).toBeNull();
  });

  test("broken storage still works for the visit", () => {
    const bad: KeyValue = { getItem: () => "{not json", setItem: () => { throw new Error("full"); }, removeItem: () => {} };
    const nb = new Notebook(bad);
    expect(nb.entries).toEqual([]);
    nb.add(run("scale-1", "glass"));
    expect(nb.entries.length).toBe(1);
  });
});

describe("training", () => {
  test("the training room's checklist is valid", () => {
    expect(validateTraining(room)).toEqual([]);
  });

  test("bad checklist data is caught", () => {
    const bad = structuredClone(room);
    bad.stations![0]!.bench = "nowhere";
    bad.checklist![0]!.stations.push("ghost");
    bad.stations![6]!.pass = { type: "answer", measure: "colour", subject: "glass", tolerance: 0.1 };
    (bad.jobs![0]!.needs[0] as MeasureNeed).measure = "colour";
    bad.induction!.push("silence");
    expect(validateTraining(bad).length).toBe(5);
  });

  test("induction plays once", () => {
    const { store, nb, t } = setup();
    expect(t.start().filter((e) => e.type === "line").length).toBe(3);
    expect(t.start().length).toBe(0);
    expect(new Training(room, nb, store).start().length).toBe(0);
  });

  test("benches are locked until their items are done", () => {
    const { t } = setup();
    expect(t.benchLocked("scale-1")).toEqual([]);
    expect(t.benchLocked("tensile-1")).toEqual(["material-properties", "chemical"]);
    expect(t.stationsAt("tensile-1")).toEqual([]);
    expect(setup(true).t.benchLocked("smart-1")).toEqual([]);
  });

  test("start lines play once per station", () => {
    const { t } = setup();
    const ev = t.enterBench("scale-1");
    expect(ev.map((e) => e.type === "line" && e.line.id)).toEqual(["weigh-start"]);
    expect(t.enterBench("scale-1")).toEqual([]);
  });

  test("material properties: five runs finish the item, open the door and unlock the container", () => {
    const { t, finish } = setup();
    const benches = ["scale-1", "furnace-1", "expansion-1", "hotplate-1"];
    for (const b of benches) expect(finish(run(b, "glass")).some((e) => e.type === "stationPassed")).toBe(true);
    expect(t.doorOpen("storage-door")).toBe(false);
    const ev = finish(run("multimeter-1", "copper"));
    const types = ev.map((e) => e.type);
    expect(types).toContain("itemDone");
    expect(ev).toContainEqual({ type: "doorOpen", id: "storage-door" });
    expect(ev).toContainEqual({ type: "benchUnlocked", id: "container-1" });
    expect(t.doorOpen("storage-door")).toBe(true);
    // A second run passes nothing again.
    expect(finish(run("scale-1", "oak"))).toEqual([]);
  });

  test("answers and rankings check the player's own runs", () => {
    const { t, finish } = setup(true);
    expect(t.answer("pull", 250).reasons[0]).toMatch(/no run/);
    finish(run("tensile-1", "mild steel", { yield: 260 }));
    expect(t.answer("pull", 340).pass).toBe(false);
    expect(t.answer("pull", 240).pass).toBe(true);

    finish(run("impact-1", "mild steel", { toughness: 40 }));
    finish(run("impact-1", "oak", { toughness: 10 }));
    expect(t.rank("strike", ["mild steel", "oak", "glass"]).reasons).toEqual(["no run of glass yet"]);
    finish(run("impact-1", "glass", { toughness: 1 }));
    expect(t.rank("strike", ["oak", "mild steel", "glass"]).pass).toBe(false);
    expect(t.rank("strike", ["mild steel", "oak", "glass"]).pass).toBe(true);
  });

  test("the whole checklist, then the client job", () => {
    const { t, finish } = setup();
    for (const b of ["scale-1", "furnace-1", "expansion-1", "hotplate-1", "multimeter-1", "container-1"]) finish(run(b, "glass"));
    expect(t.benchLocked("tensile-1")).toEqual([]);
    expect(t.jobsOffered()).toEqual([]);
    finish(run("tensile-1", "mild steel", { yield: 250, uts: 400 }));
    expect(t.answer("pull", 250).pass).toBe(true);
    finish(run("press-1", "concrete"));
    finish(run("hardness-1", "copper"));
    for (const [s, v] of [["mild steel", 40], ["oak", 10], ["glass", 1]] as const) finish(run("impact-1", s, { toughness: v }));
    const ev = t.rank("strike", ["mild steel", "oak", "glass"]).events;
    expect(ev.some((e) => e.type === "itemDone" && e.item.id === "mechanical")).toBe(true);
    expect(ev.some((e) => e.type === "jobOffered")).toBe(true);
    expect(t.benchLocked("smart-1")).toEqual([]);

    // Steel is too dense; aluminium with both measures passes; no evidence fails.
    const steel = t.notebook.entries.filter((e) => e.subject === "mild steel").map((e) => e.id);
    const s1 = t.notebook.add(run("scale-1", "mild steel", { density: 7850 }));
    expect(t.submitJob("bracket", "mild steel", [...steel, s1.id]).reasons).toEqual(["density does not meet <= 3000"]);
    const a1 = t.notebook.add(run("tensile-1", "aluminium", { uts: 300 }));
    expect(t.submitJob("bracket", "aluminium", [a1.id]).reasons[0]).toMatch(/no evidence of density/);
    const a2 = t.notebook.add(run("scale-1", "aluminium", { density: 2700 }));
    const ok = t.submitJob("bracket", "aluminium", [a1.id, a2.id]);
    expect(ok.pass).toBe(true);
    expect(ok.events.map((e) => e.type)).toEqual(["jobResult", "line"]);
    expect(t.progress.jobs.bracket).toEqual({ pick: "aluminium", pass: true });
    expect(t.submitJob("bracket", "titanium", []).reasons[0]).toMatch(/not one of/);
  });

  test("progress survives a reload; reset forgets it", () => {
    const { store, nb, t, finish } = setup();
    finish(run("scale-1", "glass"));
    const again = new Training(room, nb, store);
    expect(again.progress.passed).toEqual(["weigh"]);
    again.reset();
    expect(new Training(room, nb, store).progress.passed).toEqual([]);
    expect(t.goal(t.station("pull")!)).toBe("Measure the yield strength of mild steel and enter it (within 20%).");
  });

  test("data needs come from the materials table, with no evidence (P8)", () => {
    const { t, finish } = setup(true);
    const job = t.jobsOffered().find((j) => j.id === "lunchbox")!;
    expect(job).toBeDefined();
    const imp = (s: string, v: number) => finish(run("impact-1", s, { toughness: v }));
    imp("PP", 2); imp("acrylic", 0.15);
    const pp = t.notebook.entries.filter((e) => e.subject === "PP").map((e) => e.id);
    expect(t.submitJob("lunchbox", "PP", pp).pass).toBe(true);
    const ac = t.notebook.entries.filter((e) => e.subject === "acrylic").map((e) => e.id);
    const r = t.submitJob("lunchbox", "acrylic", ac).reasons;
    expect(r).toContain("food contact is some grades, not yes");
    expect(r).toContain("recyclable is some, not yes");
    expect(r.some((x) => x.startsWith("energy absorbed"))).toBe(true);
  });

  test("bad data needs are caught", () => {
    const bad = structuredClone(room);
    bad.jobs![1]!.needs = [{ data: "price", op: "<=", value: 1 }, { data: "cost", op: "is", value: "cheap" }, { data: "recyclable", op: "is", value: "maybe" }];
    expect(validateTraining(bad).length).toBe(3);
  });
});

describe("startAt (play from a checklist item, P10)", () => {
  test("the items it needs are done, it is open, and it is not done itself", () => {
    const { t } = setup();
    t.startAt("mechanical");
    expect(t.itemDone("material-properties")).toBe(true);
    expect(t.itemDone("chemical")).toBe(true);
    expect(t.itemDone("mechanical")).toBe(false);
    expect(t.progress.inductionDone).toBe(true);
    expect(t.benchLocked("tensile-1")).toEqual([]);
  });

  test("the first item needs nothing, so nothing is done", () => {
    const { t } = setup();
    t.startAt("material-properties");
    expect(t.progress.passed).toEqual([]);
  });
});
