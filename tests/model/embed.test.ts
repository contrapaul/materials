import { describe, expect, it } from "vitest";
import objText from "../../public/models/sample-building.obj?raw";
import { fromBase64, keptModels, modelSizeProblem, registerModels, toBase64 } from "../../src/model/embed";
import { modelReady } from "../../src/model/index";
import { readRoomFile, roomFileText } from "../../src/editor/files/file";
import { newFacility } from "../../src/editor/doc";

// Models imported in the editor live with the room: in this browser's store
// and in the exported file, not only in memory.

const bytes = new TextEncoder().encode(objText);

describe("model bytes as text", () => {
  it("come back the same", () => {
    expect(new Uint8Array(fromBase64(toBase64(bytes.buffer as ArrayBuffer)))).toEqual(bytes);
  });
  it("load straight into the model cache", async () => {
    await registerModels({ "models/kept.obj": toBase64(bytes.buffer as ArrayBuffer) });
    expect(modelReady("models/kept.obj")).toBeTruthy();
  });
});

describe("keptModels", () => {
  it("keeps only the files the room still uses", () => {
    const f = newFacility("r");
    f.models = [{ id: "m", file: "models/a.glb", pos: [0, 0, 0] }];
    expect(keptModels({ "models/a.glb": "AA", "models/gone.glb": "BB" }, f)).toEqual({ "models/a.glb": "AA" });
  });
});

describe("modelSizeProblem", () => {
  it("refuses a file over the limit and says why", () => {
    expect(modelSizeProblem("big.glb", 999e6)).toMatch(/big\.glb.*MB/);
    expect(modelSizeProblem("small.glb", 1000)).toBeNull();
  });
});

describe("room file with models", () => {
  it("carries the model bytes out and back in", () => {
    const f = newFacility("room-m");
    f.models = [{ id: "m", file: "models/kept.obj", pos: [0, 0, 0] }];
    const text = roomFileText(f, { "models/kept.obj": "QUJD", "models/old.obj": "WA==" });
    const r = readRoomFile(text);
    expect(r.errors).toEqual([]);
    expect(r.models).toEqual({ "models/kept.obj": "QUJD" });
    expect((r.facility as unknown as Record<string, unknown>).modelData).toBeUndefined();
  });
});
