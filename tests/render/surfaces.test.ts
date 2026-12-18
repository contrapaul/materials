import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  boxGeometry,
  drawSurface,
  drawSurfaceMaps,
  surfaceMaterial,
  isSurface,
  SURFACES,
  SURFACE_NAMES,
  type CanvasImage,
} from "../../src/render/surfaces";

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

describe("drawSurfaceMaps", () => {
  it("is deterministic and gives three maps of the asked size", () => {
    for (const name of SURFACE_NAMES) {
      const a = drawSurfaceMaps(name, 64)!;
      const b = drawSurfaceMaps(name, 64)!;
      for (const img of [a.colour, a.height, a.rough]) expect(img.width).toBe(64);
      expect(Array.from(a.colour.data)).toEqual(Array.from(b.colour.data));
      expect(Array.from(a.height.data)).toEqual(Array.from(b.height.data));
      expect(Array.from(a.rough.data)).toEqual(Array.from(b.rough.data));
    }
  });

  it("returns null for an unknown name", () => {
    expect(drawSurfaceMaps("does-not-exist")).toBeNull();
  });

  it("tiles: the first and last columns and rows are close", () => {
    for (const name of SURFACE_NAMES) {
      const maps = drawSurfaceMaps(name, 256)!;
      for (const [what, img] of [["colour", maps.colour], ["height", maps.height], ["rough", maps.rough]] as const) {
        expect(edgeDiff(img, "col"), `${name} ${what} columns`).toBeLessThan(12);
        expect(edgeDiff(img, "row"), `${name} ${what} rows`).toBeLessThan(12);
      }
    }
  });
});

/** Mean absolute difference between opposite edges of a tiling image. For
 *  "col" it compares the left column with the right one, row by row; for
 *  "row" the top row with the bottom one, column by column. */
function edgeDiff(img: CanvasImage, axis: "col" | "row"): number {
  const n = axis === "col" ? img.height : img.width;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = axis === "col" ? (i * img.width) * 4 : i * 4;
    const b = axis === "col" ? (i * img.width + img.width - 1) * 4 : ((img.height - 1) * img.width + i) * 4;
    sum += Math.abs(img.data[a]! - img.data[b]!);
  }
  return sum / n;
}

describe("relief", () => {
  it("rubber mat studs carry no painted top light in the colour", () => {
    const colour = drawSurfaceMaps("rubber-mat", 256)!.colour;
    const d = colour.width / 16, r = d * 0.32;
    const cx = d / 2 - 0.5, cy = d / 2 - 0.5;
    let up = 0, upN = 0, dn = 0, dnN = 0;
    for (let y = 0; y < colour.height; y++) for (let x = 0; x < colour.width; x++) {
      const dx = (x % d) - cx, dy = (y % d) - cy;
      if (Math.hypot(dx, dy) > r) continue;
      const v = colour.data[(y * colour.width + x) * 4]!;
      if (dy < 0) { up += v; upN++; } else { dn += v; dnN++; }
    }
    expect(Math.abs(up / upN - dn / dnN)).toBeLessThan(4);
  });

  it("rubber mat and lab tile height maps are not flat", () => {
    for (const name of ["rubber-mat", "lab-tile"]) {
      const h = drawSurfaceMaps(name, 256)!.height;
      let lo = 255, hi = 0;
      for (let i = 0; i < h.data.length; i += 4) { lo = Math.min(lo, h.data[i]!); hi = Math.max(hi, h.data[i]!); }
      expect(hi - lo, name).toBeGreaterThan(40);
    }
  });
});

describe("real size", () => {
  it("every surface keeps its real size on a box", () => {
    for (const name of SURFACE_NAMES) expect(SURFACES[name]!.metres, name).toBe(true);
  });

  it("brushed steel grain is the same size on a leg and a shelf", () => {
    const perMetre = (size: [number, number, number]) => {
      const uv = boxGeometry(size, "brushed-steel").getAttribute("uv");
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < uv.count; i++) { lo = Math.min(lo, uv.getX(i)); hi = Math.max(hi, uv.getX(i)); }
      return (hi - lo) / Math.max(...size);
    };
    expect(perMetre([0.1, 0.8, 0.1])).toBeCloseTo(perMetre([2.3, 0.05, 0.8]), 6);
  });
});

describe("room dressing surfaces (G6)", () => {
  it("light panels glow and nothing else does", () => {
    const panel = surfaceMaterial("light-panel", "#ffffff");
    expect(panel.emissiveIntensity).toBeGreaterThan(0);
    expect(panel.emissive.getHexString()).toBe("ffffff");
    for (const name of SURFACE_NAMES) {
      if (name === "light-panel") continue;
      expect(surfaceMaterial(name, "#ffffff").emissive.getHexString(), name).toBe("000000");
    }
  });

  it("hazard stripes are yellow and black, about half each", () => {
    const img = drawSurface("hazard-stripe", 64)!;
    let yellow = 0, black = 0;
    for (let i = 0; i < img.data.length; i += 4) {
      const [r, g, b] = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
      if (r > 200 && g > 150 && b < 60) yellow++;
      else if (r < 40 && g < 40 && b < 40) black++;
    }
    const n = img.data.length / 4;
    expect(yellow + black).toBe(n);
    expect(Math.abs(yellow - black) / n).toBeLessThan(0.1);
  });
});
