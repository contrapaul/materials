import { describe, expect, test } from "vitest";
import { sequenceOf, opensFor, jobsOfferedAt, unusedLines, stationWarnings } from "../../../src/editor/training/flow";
import training from "../../../data/rooms/training.json";
import type { Facility } from "../../../src/core/types";

const room = () => JSON.parse(JSON.stringify(training)) as Facility;

const small = (over: Partial<Facility>): Facility => ({
  meta: { id: "t", name: "t" },
  shell: [],
  playerStart: { pos: [0, 0, 0], yaw: 0 },
  benches: [],
  ...over,
});

describe("sequenceOf", () => {
  test("orders items by requires on the training room", () => {
    const seq = sequenceOf(room());
    expect(seq.missing).toEqual([]);
    expect(seq.loops).toEqual([]);
    expect(seq.order).toEqual(["material-properties", "chemical", "mechanical"]);
  });

  test("file order among equals", () => {
    const f = small({
      checklist: [
        { id: "b", title: "b", stations: [] },
        { id: "a", title: "a", stations: [] },
        { id: "c", title: "c", stations: [], requires: ["a"] },
      ],
    });
    expect(sequenceOf(f).order).toEqual(["b", "a", "c"]);
  });

  test("reports items in a loop and missing requires", () => {
    const f = small({
      checklist: [
        { id: "a", title: "a", stations: [], requires: ["b"] },
        { id: "b", title: "b", stations: [], requires: ["a"] },
        { id: "c", title: "c", stations: [], requires: ["ghost"] },
      ],
    });
    const seq = sequenceOf(f);
    expect(seq.loops.sort()).toEqual(["a", "b"]);
    expect(seq.missing).toEqual(["ghost"]);
    expect(seq.order).toEqual(["c"]);
  });
});

describe("opensFor", () => {
  test("a finish completes doors, benches, later items and jobs", () => {
    const f = small({
      checklist: [
        { id: "a", title: "a", stations: [] },
        { id: "b", title: "b", stations: [], requires: ["a"] },
      ],
      doors: [{ id: "d", pos: [0, 0, 0], size: [1, 1, 1], requires: ["a"] }],
      benches: [
        { id: "locked", kind: "tensile", pos: [0, 0, 0], facing: 0, requires: ["a", "b"] },
        { id: "free", kind: "tensile", pos: [0, 0, 0], facing: 0 },
      ],
      jobs: [
        { id: "j", title: "j", brief: "j", requires: ["a"], candidates: [], needs: [] },
        { id: "k", title: "k", brief: "k", requires: ["a", "b"], candidates: [], needs: [] },
      ],
    });
    expect(opensFor(f, "a")).toEqual({ doors: ["d"], benches: [], items: ["b"], jobs: ["j"] });
    expect(opensFor(f, "b")).toEqual({ doors: [], benches: ["locked"], items: [], jobs: ["k"] });
  });

  test("on the training room, mechanical completes the tensile-style locks", () => {
    const opens = opensFor(room(), "material-properties");
    expect(opens.doors).toContain("storage-door");
    expect(opens.items).toContain("chemical");
  });
});

describe("jobsOfferedAt", () => {
  test("mechanical offers both jobs", () => {
    const f = room();
    const offered = jobsOfferedAt(f, "mechanical");
    expect(offered.sort()).toEqual(["bracket", "lunchbox"]);
    expect(jobsOfferedAt(f, "material-properties")).toEqual([]);
  });
});

describe("unusedLines", () => {
  test("reports lines used nowhere", () => {
    const f = small({
      lines: [
        { id: "used", text: "t" },
        { id: "unused", text: "t" },
      ],
      induction: ["used"],
    });
    expect(unusedLines(f)).toEqual(["unused"]);
  });
});

describe("stationWarnings", () => {
  test("missing bench", () => {
    const f = small({ stations: [{ id: "s", bench: "nope", task: "t", pass: { type: "run" } }] });
    expect(stationWarnings(f, f.stations![0]!)).toEqual(['Bench "nope" is missing.']);
  });

  test("bench locked by a later item warns", () => {
    const f = small({
      checklist: [
        { id: "a", title: "a", stations: ["s"] },
        { id: "b", title: "b", stations: [], requires: ["a"] },
      ],
      stations: [{ id: "s", bench: "b1", task: "t", pass: { type: "run" } }],
      benches: [{ id: "b1", kind: "tensile", pos: [0, 0, 0], facing: 0, requires: ["b"] }],
    });
    const w = stationWarnings(f, f.stations![0]!);
    expect(w.length).toBe(1);
    expect(w[0]).toContain("b");
  });
});
