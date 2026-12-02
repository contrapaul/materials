import { describe, it, expect } from "vitest";
import { drawSurface, surfaceMaterial, isSurface, SURFACE_NAMES } from "../../src/render/surfaces";

describe("drawSurface", () => {
  it("is deterministic for the same surface and size", () => {
    for (const name of SURFACE_NAMES) {
      const a = drawSurface(name, 64)!;
      const b = drawSurface(name, 64)!;
      expect(Array.from(a.data)).toEqual(Array.from(b.data));
    }
  });

  it("produces non-empty textures", () => {
    for (const name of SURFACE_NAMES) {
      const img = drawSurface(name, 32)!;
      expect(img.width).toBe(32);
      expect(img.data.some((v) => v > 0)).toBe(true);
    }
  });

  it("returns null for unknown surfaces", () => {
    expect(drawSurface("does-not-exist")).toBeNull();
    expect(isSurface("does-not-exist")).toBe(false);
  });
});

describe("surfaceMaterial", () => {
  it("gives a plain material for unknown or omitted surface", () => {
    const unknown = surfaceMaterial("does-not-exist", "#ff0000");
    const omitted = surfaceMaterial(undefined, "#ff0000");
    const plain = surfaceMaterial("lab-tile", "#ff0000");
    expect(unknown.map).toBeFalsy();
    expect(omitted.map).toBeFalsy();
    expect(unknown.color.getHexString()).toBe("ff0000");
    // headless: no canvas, so no map either
    expect(plain.map).toBeFalsy();
  });

  it("caches materials per (surface, colour)", () => {
    expect(surfaceMaterial("lab-tile", "#00ff00")).toBe(surfaceMaterial("lab-tile", "#00ff00"));
    expect(surfaceMaterial("lab-tile", "#00ff00")).not.toBe(surfaceMaterial("lab-tile", "#0000ff"));
  });
});
