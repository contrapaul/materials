import { describe, expect, test } from "vitest";
import { FacilityDoc } from "../../../src/editor/doc";
import { newTrainingEntry, usedBy } from "../../../src/editor/training/refs";
import { validateFacility } from "../../../src/level/validate";
import training from "../../../data/rooms/training.json";
import type { Facility } from "../../../src/core/types";

const room = () => JSON.parse(JSON.stringify(training)) as Facility;

describe("training references in the editor", () => {
  test("renaming a checklist item renames every requires that names it", () => {
    const doc = new FacilityDoc(room());
    const before = usedBy(doc.facility, "item", "material-properties");
    expect(before.length).toBeGreaterThan(1);
    expect(doc.rename({ kind: "item", id: "material-properties" }, "properties")).toBe(true);
    expect(usedBy(doc.facility, "item", "material-properties")).toEqual([]);
    expect(usedBy(doc.facility, "item", "properties")).toEqual(before);
    expect(validateFacility(doc.facility)).toEqual([]);
  });

  test("renaming a station, a line and a bench follows them too", () => {
    const doc = new FacilityDoc(room());
    const st = doc.facility.stations![0]!;
    doc.rename({ kind: "station", id: st.id }, "first-station");
    expect(doc.facility.checklist!.some((i) => i.stations.includes("first-station"))).toBe(true);
    const line = doc.facility.lines![0]!.id;
    const uses = usedBy(doc.facility, "line", line);
    doc.rename({ kind: "line", id: line }, "hello");
    expect(usedBy(doc.facility, "line", "hello")).toEqual(uses);
    const bench = doc.facility.stations![0]!.bench;
    doc.rename({ kind: "bench", id: bench }, "bench-x");
    expect(doc.facility.stations![0]!.bench).toBe("bench-x");
    expect(validateFacility(doc.facility)).toEqual([]);
  });

  test("a taken or empty id is refused", () => {
    const doc = new FacilityDoc(room());
    const [a, b] = doc.facility.checklist!;
    expect(doc.rename({ kind: "item", id: a!.id }, b!.id)).toBe(false);
    expect(doc.rename({ kind: "item", id: a!.id }, "  ")).toBe(false);
  });

  test("deleting an item or a line drops the references, and the room stays valid", () => {
    const doc = new FacilityDoc(room());
    doc.remove([{ kind: "item", id: "material-properties" }, { kind: "line", id: doc.facility.lines![0]!.id }]);
    expect(usedBy(doc.facility, "item", "material-properties")).toEqual([]);
    expect(validateFacility(doc.facility)).toEqual([]);
  });

  test("one undo puts a rename back", () => {
    const doc = new FacilityDoc(room());
    doc.rename({ kind: "item", id: "chemical" }, "chem");
    doc.undo();
    expect(doc.facility.checklist!.some((i) => i.id === "chemical")).toBe(true);
  });

  test("new entries leave Paul's words as [Paul] and are valid", () => {
    const f = room();
    const doc = new FacilityDoc(f);
    doc.add("item", newTrainingEntry("item", "new-item", f) as never);
    doc.add("station", newTrainingEntry("station", "new-station", f) as never);
    doc.add("job", newTrainingEntry("job", "new-job", f) as never);
    doc.add("line", newTrainingEntry("line", "new-line", f) as never);
    expect(doc.facility.checklist!.at(-1)!.title).toBe("[Paul]");
    expect(validateFacility(doc.facility)).toEqual([]);
  });
});
