import { describe, expect, test } from "vitest";
import { FacilityDoc, newFacility } from "../../../src/editor/doc";
import type { Editor, PickHit } from "../../../src/editor/types";
import { placeTools } from "../../../src/editor/tools/index";

function fakeEditor(facility = newFacility("t")) {
  const doc = new FacilityDoc(facility);
  const state = { selection: [] as { kind: string; id: string }[] };
  const editor = {
    doc,
    roomId: "t",
    tools: [],
    tool: null,
    setTool() {},
    on() {},
    select(refs: { kind: string; id: string }[]) { state.selection = refs; },
    get facility() { return doc.facility; },
    get selection() { return state.selection; },
  } as unknown as Editor;
  return { editor, doc, state };
}

const floorHit: PickHit = {
  point: { x: 1.03, y: 0, z: 2.07 } as never,
  normal: { x: 0, y: 1, z: 0 } as never,
  entry: null,
  button: 0,
  shift: false,
};

describe("placeTools", () => {
  test("Box: one undo step, selects the new prim", () => {
    const tools = placeTools();
    const box = tools.find((t) => t.id === "place-box")!;
    const { editor, doc, state } = fakeEditor();
    const before = doc.facility.prims?.length ?? 0;
    box.onPick(floorHit, editor);
    expect(doc.facility.prims?.length).toBe(before + 1);
    const prim = doc.facility.prims![doc.facility.prims!.length - 1]!;
    expect(prim.pos).toEqual([1.0, 0.5, 2.1]);
    expect(state.selection).toEqual([{ kind: "prim", id: prim.id }]);
    doc.undo();
    expect((doc.facility.prims ?? []).length).toBe(before);
  });

  test("Bench: adds the bench and a prim in one undo step, selects the bench", () => {
    const tools = placeTools();
    const bench = tools.find((t) => t.id === "place-press-bench")!;
    const { editor, doc, state } = fakeEditor();
    bench.onPick(floorHit, editor);
    expect(doc.facility.benches.length).toBe(1);
    expect(doc.facility.prims?.length).toBe(1);
    expect(state.selection).toEqual([{ kind: "bench", id: doc.facility.benches[0]!.id }]);
    doc.undo();
    expect(doc.facility.benches.length).toBe(0);
    expect((doc.facility.prims ?? []).length).toBe(0);
  });

  test("Door: adds a door with empty requires", () => {
    const tools = placeTools();
    const door = tools.find((t) => t.id === "place-door")!;
    const { editor, doc } = fakeEditor();
    const wallHit: PickHit = {
      ...floorHit,
      point: { x: 6.0, y: 1.5, z: 1.0 } as never,
      normal: { x: 1, y: 0, z: 0 } as never,
    };
    door.onPick(wallHit, editor);
    expect(doc.facility.doors?.length).toBe(1);
    expect(doc.facility.doors![0]!.requires).toEqual([]);
    expect(doc.facility.doors![0]!.size).toEqual([0.2, 2.1, 1.0]);
  });

  test("Start: moves the player start in one undo step", () => {
    const tools = placeTools();
    const start = tools.find((t) => t.id === "place-start")!;
    const { editor, doc, state } = fakeEditor();
    start.onPick(floorHit, editor);
    expect(doc.facility.playerStart.pos).toEqual([1.0, 0, 2.1]);
    expect(state.selection).toEqual([{ kind: "start", id: "start" }]);
    doc.undo();
    expect(doc.facility.playerStart.pos).toEqual([0, 0, 3.5]);
  });
});
