import { describe, expect, test } from "vitest";
import { inductionMove, newDataNeed, newMeasureNeed, switchDataNeedField, isMeasureNeed } from "../../../src/editor/training/jobs";

describe("need construction", () => {
  test("a measure need keeps its kind, measure, op and value", () => {
    expect(newMeasureNeed("tensile", "yield", ">=", 250)).toEqual({ kind: "tensile", measure: "yield", op: ">=", value: 250 });
  });

  test("a number data need starts at most 0; a word field picks the first allowed word", () => {
    expect(newDataNeed("cost")).toEqual({ data: "cost", op: "<=", value: 0 });
    expect(newDataNeed("recyclable")).toEqual({ data: "recyclable", op: "is", value: "yes" });
  });

  test("isMeasureNeed tells the two kinds apart", () => {
    expect(isMeasureNeed(newMeasureNeed("tensile", "E", ">=", 1))).toBe(true);
    expect(isMeasureNeed(newDataNeed("cost"))).toBe(false);
  });
});

describe("switching a data need between number and word fields", () => {
  test("number to word keeps nothing but the field, and picks an allowed word", () => {
    const n = { data: "cost", op: "<=" as const, value: 3 };
    const w = switchDataNeedField(n, "recyclable");
    expect(w).toEqual({ data: "recyclable", op: "is", value: "yes" });
  });

  test("word to number keeps a numeric value and drops the 'is' op", () => {
    const w = { data: "recyclable", op: "is" as const, value: ["yes", "some"] };
    const n = switchDataNeedField(w, "co2");
    expect(n).toEqual({ data: "co2", op: "<=", value: 0 });
  });

  test("word to number keeps a numeric value and the op", () => {
    const n = switchDataNeedField({ data: "biodegradable", op: "is", value: "yes" }, "cost");
    expect(n).toEqual({ data: "cost", op: "<=", value: 0 });
  });

  test("number to word keeps words still allowed", () => {
    const n = { data: "cost", op: ">=" as const, value: 3 };
    const w = switchDataNeedField(n, "foodContact");
    expect(w.op).toBe("is");
    expect(Array.isArray(w.value) ? w.value : [w.value]).toEqual(["yes"]);
  });

  test("word to word keeps the chosen words that are still allowed", () => {
    const w = { data: "recyclable", op: "is" as const, value: ["yes", "some"] };
    const w2 = switchDataNeedField(w, "foodContact");
    expect(w2).toEqual({ data: "foodContact", op: "is", value: "yes" });
  });
});

describe("induction order", () => {
  test("moving up and down swaps with the neighbour", () => {
    expect(inductionMove(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(inductionMove(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
  });

  test("moving at the ends leaves the order alone", () => {
    expect(inductionMove(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(inductionMove(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });

  test("an unknown id returns a copy of the order", () => {
    const out = inductionMove(["a"], "zzz", 1);
    expect(out).toEqual(["a"]);
    expect(out).not.toBe(["a"]);
  });
});
