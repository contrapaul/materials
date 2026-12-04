import { describe, it, expect } from "vitest";
import { modelProblem, unitsScale, unitsValue } from "../../../src/editor/panels/model";

describe("model units", () => {
  it("maps scale to a units label", () => {
    expect(unitsValue(0.001)).toBe("millimetres");
    expect(unitsValue(0.01)).toBe("centimetres");
    expect(unitsValue(1)).toBe("metres");
    expect(unitsValue(0.0254)).toBe("inches");
    expect(unitsValue(undefined)).toBe("metres");
    expect(unitsValue(0.033)).toBe("custom");
  });
  it("maps a units label to a scale", () => {
    expect(unitsScale("millimetres")).toBe(0.001);
    expect(unitsScale("custom")).toBeNull();
    expect(unitsScale("furlongs")).toBeNull();
  });
});

describe("model problems", () => {
  it("reports a load error as an error", () => {
    const p = modelProblem({ id: "model-1", error: "missing file", size: null });
    expect(p?.severity).toBe("error");
    expect(p?.text).toContain("model-1");
    expect(p?.text).toContain("missing file");
  });
  it("reports an oversized or tiny model as a check-units warning", () => {
    expect(modelProblem({ id: "model-1", error: null, size: [250, 2, 2] })?.severity).toBe("warning");
    expect(modelProblem({ id: "model-1", error: null, size: [0.2, 0.2, 0.2] })?.severity).toBe("warning");
    expect(modelProblem({ id: "model-1", error: null, size: [12, 3, 10] })).toBeNull();
  });
  it("is quiet when the model is still loading", () => {
    expect(modelProblem({ id: "model-1", error: null, size: null })).toBeNull();
  });
});
