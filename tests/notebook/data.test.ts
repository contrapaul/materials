import { describe, expect, test } from "vitest";
import { MATERIALS } from "../../src/sim/materials";
import { formatNumber, fieldText, sortMaterials, filterFamily, familyOptions, dataNeedMark } from "../../src/notebook/data";
import type { DataNeed } from "../../src/core/types";

const plastic = MATERIALS.find((m) => m.family === "plastic")!;
const metal = MATERIALS.find((m) => m.family === "metal")!;

describe("format numbers", () => {
  test("two significant figures", () => {
    expect(formatNumber(2700)).toBe("2700");
    expect(formatNumber(2.7)).toBe("2.7");
    expect(formatNumber(0.35)).toBe("0.35");
    expect(formatNumber(0)).toBe("0");
  });
});

describe("field text", () => {
  test("numbers formatted, words as-is", () => {
    expect(fieldText(metal, "cost")).toBe(formatNumber(metal.cost));
    expect(fieldText(plastic, "toxicity")).toBe(plastic.toxicity);
  });
});

describe("sort materials", () => {
  test("by a number field, ascending and reversed", () => {
    const asc = sortMaterials(MATERIALS, "cost", "asc");
    for (let i = 1; i < asc.length; i++) expect(asc[i]!.cost).toBeGreaterThanOrEqual(asc[i - 1]!.cost);
    const desc = sortMaterials(MATERIALS, "cost", "desc");
    expect(desc[0]!.cost).toBeGreaterThanOrEqual(desc[desc.length - 1]!.cost);
  });

  test("by a word field in values order, best first", () => {
    const rows = sortMaterials(MATERIALS, "foodContact", "asc");
    const order = ["yes", "some grades", "no"];
    const ranks = rows.map((m) => order.indexOf(m.foodContact));
    for (let i = 1; i < ranks.length; i++) expect(ranks[i]!).toBeGreaterThanOrEqual(ranks[i - 1]!);
    const rev = sortMaterials(MATERIALS, "foodContact", "desc");
    expect(rev[0]!.foodContact).toBe("no");
  });

  test("by family uses the name as a tie-break", () => {
    const rows = sortMaterials(MATERIALS, "family", "asc");
    expect(rows.map((m) => m.family)).toEqual([...rows.map((m) => m.family)].sort());
  });
});

describe("filter family", () => {
  test("keeps only the chosen family, 'all' keeps everything", () => {
    const plastics = filterFamily(MATERIALS, "plastic");
    expect(plastics.length).toBeGreaterThan(0);
    expect(plastics.every((m) => m.family === "plastic")).toBe(true);
    expect(filterFamily(MATERIALS, "all").length).toBe(MATERIALS.length);
  });

  test("family options start with 'all' and use PLAN order", () => {
    const opts = familyOptions();
    expect(opts[0]).toBe("all");
    expect(opts).toContain("plastic");
    expect(opts.indexOf("metal")).toBeLessThan(opts.indexOf("plastic"));
  });
});

describe("data need marks", () => {
  test("met and unmet, numbers and words", () => {
    const cheap: DataNeed = { data: "cost", op: "<=", value: 3 };
    expect(dataNeedMark(cheap, plastic).met).toBe(plastic.cost <= 3);
    const safe: DataNeed = { data: "foodContact", op: "is", value: ["yes", "some grades"] };
    expect(dataNeedMark(safe, plastic).met).toBe(["yes", "some grades"].includes(plastic.foodContact));
  });

  test("missing material is unmet and marked [Paul]", () => {
    const need: DataNeed = { data: "cost", op: "<=", value: 1 };
    expect(dataNeedMark(need, undefined)).toEqual({ met: false, valueText: "[Paul]" });
  });
});
