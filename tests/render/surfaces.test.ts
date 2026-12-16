import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { boxGeometry, drawSurface, surfaceMaterial, isSurface, SURFACE_NAMES } from "../../src/render/surfaces";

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

  it("wood and rubber tops reflect far less than the laminate one", () => {
    const laminate = surfaceMaterial("laminate", "#808080");
    expect(laminate).not.toBeInstanceOf(THREE.MeshPhysicalMaterial); // full mirror share
    for (const name of ["wood-top", "rubber-mat"]) {
      const m = surfaceMaterial(name, "#808080") as THREE.MeshPhysicalMaterial;
      expect(m.roughness).toBeGreaterThan(laminate.roughness);
      expect(m.specularIntensity).toBeLessThan(0.5);
    }
  });

  it("keeps a surface in metres the same size on a long box and a short one", () => {
    const repeats = (w: number) => {
      const uv = boxGeometry([w, 0.08, 0.9], "wood-top").getAttribute("uv");
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < uv.count; i++) { lo = Math.min(lo, uv.getX(i)); hi = Math.max(hi, uv.getX(i)); }
      return hi - lo;
    };
    expect(repeats(2.4)).toBeCloseTo(2);
    expect(repeats(1.2)).toBeCloseTo(1);
  });

  it("caches materials per (surface, colour)", () => {
    expect(surfaceMaterial("lab-tile", "#00ff00")).toBe(surfaceMaterial("lab-tile", "#00ff00"));
    expect(surfaceMaterial("lab-tile", "#00ff00")).not.toBe(surfaceMaterial("lab-tile", "#0000ff"));
  });
});
