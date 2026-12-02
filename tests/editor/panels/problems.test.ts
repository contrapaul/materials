import { describe, it, expect } from "vitest";
import { namedId, problemsFor } from "../../../src/editor/panels/problems";
import { newFacility } from "../../../src/editor/doc";

describe("problems", () => {
  it("picks the longest id that appears alone", () => {
    expect(namedId("prim prim-12: out of bounds", ["prim-1", "prim-12"])).toBe("prim-12");
    expect(namedId("shell floor: bad", ["floor", "floor-2"])).toBe("floor");
    expect(namedId("nothing", ["floor"])).toBeNull();
  });
  it("runs the validator and maps player start to a start ref", () => {
    const f = newFacility("r");
    f.playerStart.pos = [100, 0, 0];
    const problems = problemsFor(f);
    expect(problems.some((p) => p.id === "start" && p.ref?.kind === "start")).toBe(true);
  });
});
