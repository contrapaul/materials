import { describe, expect, it } from "vitest";
import { exportFileName, readRoomFile } from "../../../src/editor/files/file";
import { newFacility } from "../../../src/editor/doc";

describe("exportFileName", () => {
  it("uses the room id", () => {
    const f = newFacility("room-abc123");
    expect(exportFileName(f)).toBe("room-abc123.json");
  });
  it("falls back to room.json when the id is empty", () => {
    const f = newFacility("");
    expect(exportFileName(f)).toBe("room.json");
  });
});

describe("readRoomFile", () => {
  it("rejects bad JSON", () => {
    const r = readRoomFile("{not json");
    expect(r.facility).toBeUndefined();
    expect(r.errors[0]).toMatch(/not a room file/);
  });
  it("rejects non-objects", () => {
    expect(readRoomFile("[1,2]").errors.length).toBeGreaterThan(0);
  });
  it("rejects a room missing structural fields", () => {
    const r = readRoomFile(JSON.stringify({ meta: { id: "x" } }));
    expect(r.facility).toBeUndefined();
    expect(r.errors.some((e) => e.includes("shell"))).toBe(true);
    expect(r.errors.some((e) => e.includes("playerStart"))).toBe(true);
  });
  it("accepts a valid room", () => {
    const f = newFacility("room-test");
    const r = readRoomFile(JSON.stringify(f));
    expect(r.errors).toEqual([]);
    expect(r.facility?.meta.id).toBe("room-test");
  });
  it("reports validator problems", () => {
    const f = newFacility("room-test");
    f.prims = [{ id: "prim-1", shape: "box", pos: [0, 1.75, 0], size: [1, 1, 1], colour: "#fff", behaviour: "solid" }];
    f.playerStart = { pos: [0, 1.75, 0], yaw: 0 };
    const r = readRoomFile(JSON.stringify(f));
    expect(r.facility).toBeUndefined();
    expect(r.errors.some((e) => e.includes("solid prim"))).toBe(true);
  });
});
