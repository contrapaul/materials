import type { CanvasImage, SurfaceMaps } from "./surfaces";

// Lab painters, in greys (0 dark, 255 light); the thing's colour tints them.
// Each painter draws the colour, height and roughness maps in one pass from
// the same rng, so the relief lines up with the colour. Height: 128 is flat,
// higher is raised. Rough: 255 is the surface's own roughness, lower shinier.
// Every map tiles: its left edge meets its right, top its bottom. Randomness
// comes only from the seeded rng surfaces.ts hands in. Nothing is finer than
// 2 px, so walking past a wall does not shimmer.

type Rng = () => number;

/** Height of an unraised pixel. */
const FLAT = 128;

function setPx(img: CanvasImage, x: number, y: number, v: number) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, Math.round(v)));
  img.data[i + 3] = 255;
}

function addPx(img: CanvasImage, x: number, y: number, dv: number) {
  const i = (y * img.width + x) * 4;
  setPx(img, x, y, img.data[i]! + dv);
}

function fill(img: CanvasImage, v: number) {
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
}

/** Distance from (x, y) to (cx, cy) with the texture wrapping on both axes,
 *  so anything drawn with it tiles by itself. Sample at cell centres
 *  (x + 0.5) so the two edge columns are truly the same point on the wrap. */
function wrapDist(img: CanvasImage, x: number, y: number, cx: number, cy: number) {
  const dx = Math.min(Math.abs(x - cx), img.width - Math.abs(x - cx));
  const dy = Math.min(Math.abs(y - cy), img.height - Math.abs(y - cy));
  return Math.hypot(dx, dy);
}

/** Largest divisor of size that is at most want (and at least 2). */
function fitCell(size: number, want: number): number {
  for (let c = Math.max(2, Math.min(want, size)); c >= 2; c--) if (size % c === 0) return c;
  return 1;
}

/** Smooth noise from a wrapped lattice of random values, bilinearly read.
 *  The cell size sets the smallest detail, so keep it at 2 px or more. */
function latticeNoise(rng: Rng, img: CanvasImage, amount: number, cellx: number, celly: number) {
  const w = img.width, h = img.height;
  const cx = fitCell(w, cellx), cy = fitCell(h, celly);
  const gw = w / cx, gh = h / cy;
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = rng() - 0.5;
  const at = (ix: number, iy: number) => g[(iy % gh) * gw + (ix % gw)]!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = x / cx, gy = y / cy;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const v = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy)
      + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    addPx(img, x, y, v * 2 * amount);
  }
}

function softNoise(rng: Rng, img: CanvasImage, amount: number, cell = 4) {
  latticeNoise(rng, img, amount, cell, cell);
}

// One sealed floor: near white, so the floor keeps its own colour, with
// faint sheen blotches and wide shallow trowel arcs in the relief.
function paintSealedConcrete(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height;
  fill(colour, 240); fill(height, FLAT); fill(rough, 255);
  for (let i = 0; i < 12; i++) {
    const cx = rng() * w, cy = rng() * h, r = 8 + rng() * 26;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = wrapDist(colour, x + 0.5, y + 0.5, cx, cy);
      if (d > r) continue;
      const i4 = (y * w + x) * 4;
      const c = Math.round(colour.data[i4]! * (1 - 0.05 * (1 - d / r)));
      colour.data[i4] = colour.data[i4 + 1] = colour.data[i4 + 2] = c;
      const rr = Math.round(255 - 80 * (1 - d / r));
      rough.data[i4] = rough.data[i4 + 1] = rough.data[i4 + 2] = rr;
    }
  }
  for (let i = 0; i < 9; i++) {
    const cx = rng() * w, cy = rng() * h, r = 40 + rng() * 70, amp = (rng() - 0.5) * 36;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.abs(wrapDist(height, x + 0.5, y + 0.5, cx, cy) - r);
      if (d > 18) continue;
      addPx(height, x, y, amp * (1 - d / 18));
    }
  }
  softNoise(rng, colour, 4);
  softNoise(rng, height, 9);      // fine grit
  softNoise(rng, rough, 10, 16);
}

// Lab floor and wall tile: 4 x 4 grid, grout seams recessed and rougher
// than the tiles. No painted light in the colour: the bump map does that.
function paintLabTile(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height, t = 64, g = 2;
  fill(colour, 140); fill(height, 78); fill(rough, 255);
  for (let ty = 0; ty < h / t; ty++) for (let tx = 0; tx < w / t; tx++) {
    const v = 188 + Math.round(rng() * 30);
    for (let y = ty * t + g; y < (ty + 1) * t - g; y++) {
      for (let x = tx * t + g; x < (tx + 1) * t - g; x++) {
        setPx(colour, x, y, v);
        setPx(height, x, y, FLAT + 24);
        setPx(rough, x, y, 205);
      }
    }
  }
  softNoise(rng, colour, 8);
  softNoise(rng, height, 7);
  softNoise(rng, rough, 10, 16);
}

// Wall paint: near white, so the wall keeps its own colour; faint vertical
// roller streaks and a slight stipple.
function paintPaintedWall(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height;
  fill(colour, 248); fill(height, FLAT); fill(rough, 250);
  for (let i = 0; i < 14; i++) {
    const x = Math.floor(rng() * w), v = 242 + Math.round(rng() * 6);
    for (let y = 0; y < h; y++) { setPx(colour, x, y, v); setPx(colour, x + 1, y, v); }
  }
  softNoise(rng, colour, 2);
  softNoise(rng, height, 5, 2);   // roller stipple, nearly flat
  softNoise(rng, rough, 6, 16);
}

// Brushed metal: fine streaks along one direction, a few of them shinier.
function paintBrushedSteel(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  fill(colour, 172); fill(height, FLAT); fill(rough, 255);
  latticeNoise(rng, colour, 14, 32, 2);
  latticeNoise(rng, height, 20, 32, 2);
  latticeNoise(rng, rough, 45, 32, 4);
}

// Bench laminate: flat, fine speckle, slightly warm.
function paintLaminate(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height;
  fill(colour, 205); fill(height, FLAT); fill(rough, 255);
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(rng() * w), y = Math.floor(rng() * h);
    const v = 180 + Math.round(rng() * 50);
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      setPx(colour, (x + dx) % w, (y + dy) % h, v);
    }
  }
  softNoise(rng, colour, 5);
  softNoise(rng, height, 5, 2);   // almost flat
  softNoise(rng, rough, 8, 16);
}

// Wood top: boards running left to right, each with its own shade and long
// wavy grain, with a groove where two boards meet. Matt throughout. A board
// reads its grain rows in a ring, so the last row meets the first and the
// seam between boards tiles like every other board line.
function paintWoodTop(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height;
  fill(height, FLAT); fill(rough, 255);
  const boards = 8, bh = h / boards;
  const wrap = (y: number) => ((y % h) + h) % h;
  for (let b = 0; b < boards; b++) {
    const shade = 196 + rng() * 34, phase = rng() * Math.PI * 2, bend = 1 + rng() * 2;
    const grain = Array.from({ length: Math.round(bh) }, () => (rng() - 0.5) * 34);
    const top = Math.round(b * bh), end = Math.round((b + 1) * bh), n = grain.length;
    const row = (k: number) => grain[((k % n) + n) % n]!;
    for (let y = top; y < end; y++) for (let x = 0; x < w; x++) {
      const wave = Math.sin((x / w) * Math.PI * 2 + phase) * bend + bend;
      const g = y - top + wave, k = Math.floor(g), f = g - k;
      const gline = row(k) * (1 - f) + row(k + 1) * f;
      setPx(colour, x, y, shade + gline);
      setPx(height, x, y, FLAT + gline * 0.6);
    }
  }
  // Grooves on the board lines, one row either side, after all the boards
  // are drawn so no board paints over a seam. The seam between the last
  // board and the first matches all the others.
  for (let b = 0; b < boards; b++) {
    const top = Math.round(b * bh);
    for (let x = 0; x < w; x++) {
      setPx(colour, x, wrap(top), 118);
      setPx(colour, x, wrap(top - 1), 118);
      setPx(height, x, wrap(top), FLAT - 52);
      setPx(height, x, wrap(top - 1), FLAT - 52);
    }
  }
  latticeNoise(rng, height, 8, 64, 2);  // fine grain lines along the boards
  softNoise(rng, colour, 5);
  softNoise(rng, rough, 6, 16);
}

// Rubber mat: flat, with a grid of raised round studs. The studs are one
// flat colour: their relief is in the height map, not painted light.
function paintRubberMat(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height;
  fill(colour, 176); fill(height, FLAT); fill(rough, 255);
  const d = w / 16, r = d * 0.32;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x % d) - d / 2 + 0.5, dy = (y % d) - d / 2 + 0.5, q = Math.hypot(dx, dy) / r;
    if (q > 1) continue;
    setPx(colour, x, y, 205);
    setPx(height, x, y, FLAT + Math.round(76 * (1 - q * q)));
  }
  softNoise(rng, colour, 6);
  softNoise(rng, height, 7);
  softNoise(rng, rough, 10, 16);
}

// Light panel: a near white prismatic diffuser, a faint square grid. Its
// glow comes from the surface's glow value, not from the painted greys.
function paintLightPanel(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height, d = fitCell(w, 16);
  fill(colour, 255); fill(height, FLAT); fill(rough, 200);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const line = (v: number) => v % d === 0 || v % d === d - 1;   // 2 px, across the wrap
    if (line(x) || line(y)) { setPx(colour, x, y, 236); setPx(height, x, y, FLAT - 20); }
  }
  softNoise(rng, rough, 6, 16);
}

/** Writes one RGB pixel; the colour map is the only one with hue. */
function setRgb(img: CanvasImage, x: number, y: number, rgb: readonly [number, number, number]) {
  const i = (y * img.width + x) * 4;
  img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255;
}

// Hazard stripes: yellow and black bands at 45 degrees. This one paints its
// own colours (use it with white), since a grey cannot make yellow. The
// period divides the size, so the bands run on across the wrap.
function paintHazardStripe(maps: SurfaceMaps, rng: Rng) {
  const { colour, height, rough } = maps;
  const w = colour.width, h = colour.height, period = fitCell(w, w / 4);
  const yellow = [232, 182, 24] as const, black = [28, 28, 30] as const;
  fill(height, FLAT); fill(rough, 235);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    setRgb(colour, x, y, (x + y) % period < period / 2 ? yellow : black);
  }
  softNoise(rng, height, 4, 4);   // worn paint, nearly flat
  softNoise(rng, rough, 12, 16);
}

export const LAB_PAINTERS: Record<string, (maps: SurfaceMaps, rng: Rng) => void> = {
  "sealed-concrete": paintSealedConcrete,
  "lab-tile": paintLabTile,
  "painted-wall": paintPaintedWall,
  "brushed-steel": paintBrushedSteel,
  "laminate": paintLaminate,
  "wood-top": paintWoodTop,
  "rubber-mat": paintRubberMat,
  "light-panel": paintLightPanel,
  "hazard-stripe": paintHazardStripe,
};
