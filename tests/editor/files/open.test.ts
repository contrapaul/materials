import { describe, expect, it } from "vitest";
import { openChoice } from "../../../src/editor/files/open";
import { newFacility } from "../../../src/editor/doc";
import { validateFacility } from "../../../src/level/validate";

describe("openChoice", () => {
  const stored = ["room-b", "room-a"]; // newest first
  const builtIn = ["training"];
  it("opens the room the address names", () => {
    expect(openChoice("room-a", stored, builtIn)).toEqual({ kind: "stored", id: "room-a" });
  });
  it("opens a built-in room only when asked, as a copy", () => {
    expect(openChoice("training", stored, builtIn)).toEqual({ kind: "builtIn", id: "training" });
  });
  it("otherwise opens the room saved last", () => {
    expect(openChoice(null, stored, builtIn)).toEqual({ kind: "stored", id: "room-b" });
    expect(openChoice("gone", stored, builtIn)).toEqual({ kind: "stored", id: "room-b" });
  });
  it("starts a new room when none is saved", () => {
    expect(openChoice(null, [], builtIn)).toEqual({ kind: "new" });
  });
});

describe("newFacility", () => {
  const f = newFacility("r");
  it("is a floor, one light and the player start", () => {
    expect(f.shell.map((b) => b.id)).toEqual(["floor"]);
    expect(f.lights).toHaveLength(1);
    expect(f.benches).toEqual([]);
    expect(validateFacility(f)).toEqual([]);
  });
  it("takes a bench standing on the floor", () => {
    const g = newFacility("r");
    g.benches.push({ id: "b", kind: "press", pos: [0, 0.92, -2], facing: 0, reach: 1.8 });
    expect(validateFacility(g)).toEqual([]);
  });
});

describe("hasCeiling", () => {
  it("is false for a new room and true for the training room", async () => {
    const { hasCeiling } = await import("../../../src/level/validate");
    const training = (await import("../../../data/rooms/training.json")).default;
    expect(hasCeiling(newFacility("r").shell)).toBe(false);
    expect(hasCeiling(training.shell as never)).toBe(true);
  });
});
