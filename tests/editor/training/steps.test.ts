import { describe, expect, test } from "vitest";
import type { Facility } from "../../../src/core/types";
import { allowedRequires, setPassType, stationsWithUsage, requiresTransitive } from "../../../src/editor/training/steps";

const room = (checklist: { id: string; requires?: string[]; stations?: string[] }[], stations: string[] = []): Facility => ({
  meta: { id: "t", name: "t" },
  shell: [],
  playerStart: { pos: [0, 0, 0], yaw: 0 },
  benches: [],
  checklist: checklist.map((i) => ({ id: i.id, title: "t", stations: i.stations ?? [], requires: i.requires })),
  stations: stations.map((id) => ({ id, bench: "b", task: "t", pass: { type: "run" as const } })),
}) as Facility;

describe("requires loop check", () => {
  const f = room([
    { id: "a", requires: ["b"] },
    { id: "b", requires: ["c"] },
    { id: "c" },
  ]);

  test("items that would loop back onto this one are refused", () => {
    // c requires nothing, but a -> b -> c; adding c to a is fine; adding a to a never.
    expect(allowedRequires(f, "a")).toEqual(["b", "c"]);
    // a -> b -> c: adding either a or b to c would loop.
    expect(allowedRequires(f, "c")).toEqual([]);
  });

  test("an item requiring transitively back onto this one is excluded", () => {
    const g = room([
      { id: "a" },
      { id: "b", requires: ["a"] },
      { id: "c", requires: ["b"] },
    ]);
    // Adding b to a would require a -> ... no: allowedRequires(g, "a") excludes any item whose transitive requires include a.
    expect(allowedRequires(g, "a")).toEqual([]); // b requires a; c requires b requires a
    expect(allowedRequires(g, "b")).toEqual(["a"]); // c requires b, so c is refused; a is fine.
  });

  test("the item itself is never offered", () => {
    expect(allowedRequires(room([{ id: "a" }, { id: "b" }]), "a")).toEqual(["b"]);
  });

  test("requiresTransitive sees past one level", () => {
    expect(requiresTransitive(f, "a", "c")).toBe(true);
    expect(requiresTransitive(f, "c", "a")).toBe(false);
  });
});

describe("stations not in any item", () => {
  test("lists each station with the item that holds it", () => {
    const f = room([{ id: "i1", stations: ["s1", "s2"] }, { id: "i2", stations: ["s2"] }], ["s1", "s2", "s3"]);
    expect(stationsWithUsage(f)).toEqual([
      { id: "s1", inItem: "i1" },
      { id: "s2", inItem: "i1" }, // first item wins the display
      { id: "s3", inItem: undefined },
    ]);
  });
});

describe("pass condition type switch", () => {
  test("run to answer keeps the subject, takes the fallback measure, default tolerance", () => {
    expect(setPassType({ type: "run", subject: "mild steel", count: 2 }, "answer", "yield"))
      .toEqual({ type: "answer", measure: "yield", subject: "mild steel", tolerance: 0.2 });
  });

  test("answer to run keeps the subject, drops the measure", () => {
    expect(setPassType({ type: "answer", measure: "yield", subject: "mild steel", tolerance: 0.2 }, "run", "yield"))
      .toEqual({ type: "run", subject: "mild steel", count: 1 });
  });

  test("rank to run drops the subjects", () => {
    expect(setPassType({ type: "rank", measure: "yield", subjects: ["a", "b"] }, "run", "yield"))
      .toEqual({ type: "run", subject: undefined, count: 1 });
  });

  test("run to rank starts empty but keeps the measure if it fits", () => {
    expect(setPassType({ type: "run", count: 3 }, "rank", "yield"))
      .toEqual({ type: "rank", measure: "yield", subjects: [] });
  });

  test("rank keeps its measure and subjects when re-switching", () => {
    const cond = { type: "rank" as const, measure: "uts", subjects: ["a"] };
    expect(setPassType(cond, "answer", "yield")).toMatchObject({ type: "answer", measure: "uts", tolerance: 0.2 });
    expect(setPassType(cond, "rank", "yield")).toEqual(cond);
  });
});
