import { describe, expect, it } from "vitest";
import { mean } from "../../src/specimen/maths";

describe("mean", () => {
  it("averages values", () => {
    expect(mean([1, 2, 3])).toBe(2);
  });
  it("returns 0 for empty", () => {
    expect(mean([])).toBe(0);
  });
});
