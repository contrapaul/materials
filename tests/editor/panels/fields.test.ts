import { describe, it, expect } from "vitest";
import { degToRad, radToDeg, parseVec3, parseNumber, formatVec3 } from "../../../src/editor/panels/fields";

describe("fields", () => {
  it("converts degrees and radians", () => {
    expect(degToRad(180)).toBeCloseTo(Math.PI);
    expect(radToDeg(degToRad(45))).toBeCloseTo(45);
    expect(radToDeg(0)).toBe(0);
  });
  it("parses numbers", () => {
    expect(parseNumber("1.5")).toBe(1.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
  });
  it("parses vector fields", () => {
    expect(parseVec3("1, 2, 3")).toEqual([1, 2, 3]);
    expect(parseVec3("1 2 3")).toEqual([1, 2, 3]);
    expect(parseVec3("1, 2")).toBeNull();
    expect(parseVec3("a, b, c")).toBeNull();
  });
  it("formats vectors", () => {
    expect(formatVec3([1, 2.5, 3])).toBe("1, 2.5, 3");
  });
});
