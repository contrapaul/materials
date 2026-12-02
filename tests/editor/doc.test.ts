import { describe, expect, test } from "vitest";
import { FacilityDoc, newFacility } from "../../src/editor/doc";

describe("FacilityDoc", () => {
  test("add, change, undo and redo", () => {
    const d = new FacilityDoc(newFacility("t"));
    let changes = 0;
    d.onChange(() => changes++);
    const ref = d.add("prim", { id: "prim-1", shape: "box", pos: [0, 0.5, 0], size: [1, 1, 1], colour: "#fff", behaviour: "solid" } as never);
    d.change(ref, { pos: [1, 0.5, 0] });
    expect((d.get(ref) as { pos: number[] }).pos[0]).toBe(1);
    d.undo();
    expect((d.get(ref) as { pos: number[] }).pos[0]).toBe(0);
    d.undo();
    expect(d.get(ref)).toBeUndefined();
    d.redo();
    expect(d.get(ref)).toBeDefined();
    expect(changes).toBe(5);
  });
  test("an edit that changes nothing is not an undo step", () => {
    const d = new FacilityDoc(newFacility("t"));
    d.change({ kind: "start", id: "start" }, { yaw: 0 });
    expect(d.canUndo).toBe(false);
  });
  test("nextId, duplicate and remove", () => {
    const d = new FacilityDoc(newFacility("t"));
    d.add("bench", { id: d.nextId("bench"), kind: "press", pos: [0, 0.9, 0], facing: 0 } as never);
    const [copy] = d.duplicate([{ kind: "bench", id: "bench-1" }]);
    expect(copy).toEqual({ kind: "bench", id: "bench-2" });
    expect((d.get(copy!) as { pos: number[] }).pos[0]).toBe(0.5);
    d.remove([{ kind: "bench", id: "bench-1" }, { kind: "start", id: "start" }]);
    expect(d.list("bench").map((b) => b.id)).toEqual(["bench-2"]);
    expect(d.facility.playerStart).toBeDefined();
  });
});
