import type { CanvasImage } from "./surfaces";

// Lab painters, in greys (0 dark, 255 light); the thing's colour tints them.
// Every painter tiles: its left edge meets its right, top its bottom.
// Randomness comes only from the seeded rng surfaces.ts hands in.

type Rng = () => number;

function setPx(img: CanvasImage, x: number, y: number, v: number) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, Math.round(v)));
  img.data[i + 3] = 255;
}

function fill(img: CanvasImage, v: number) {
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
}

function noise(rng: Rng, img: CanvasImage, amount: number) {
  const base = img.data.slice();
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const i = (y * img.width + x) * 4;
    setPx(img, x, y, base[i]! + (rng() - 0.5) * 2 * amount);
  }
}

// One sealed floor: grey with faint blotches and a hint of sheen streaks.
function paintSealedConcrete(img: CanvasImage, rng: Rng) {
  fill(img, 182);
  for (let i = 0; i < 12; i++) {
    const cx = rng() * img.width, cy = rng() * img.height, r = 8 + rng() * 26;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      const dx = Math.min(Math.abs(x - cx), img.width - Math.abs(x - cx));
      const dy = Math.min(Math.abs(y - cy), img.height - Math.abs(y - cy));
      if (dx * dx + dy * dy <= r * r) {
        const i2 = (y * img.width + x) * 4;
        img.data[i2] = img.data[i2 + 1] = img.data[i2 + 2] = Math.round(img.data[i2]! * 0.86);
      }
    }
  }
  noise(rng, img, 8);
}

// Lab floor and wall tile: big grid, bevelled.
function paintLabTile(img: CanvasImage, rng: Rng) {
  fill(img, 148);
  const t = 64;
  for (let ty = 0; ty < img.height / t; ty++) for (let tx = 0; tx < img.width / t; tx++) {
    const v = 188 + Math.round(rng() * 30);
    for (let y = ty * t + 2; y < (ty + 1) * t - 2; y++) {
      for (let x = tx * t + 2; x < (tx + 1) * t - 2; x++) setPx(img, x, y, v);
    }
    // subtle bevel: darker at the bottom edge of each tile
    for (let x = tx * t + 2; x < (tx + 1) * t - 2; x++) {
      setPx(img, x, (ty + 1) * t - 3, Math.min(img.data[(((ty + 1) * t - 3) * img.width + x) * 4]!, 152));
    }
  }
  noise(rng, img, 10);
}

// Wall paint: smooth with faint vertical streaks.
function paintPaintedWall(img: CanvasImage, rng: Rng) {
  fill(img, 208);
  const streaks = 14;
  for (let i = 0; i < streaks; i++) {
    const x = Math.floor(rng() * img.width);
    for (let y = 0; y < img.height; y++) {
      const v = 200 + Math.round(rng() * 14);
      setPx(img, x, y, v);
    }
  }
  noise(rng, img, 5);
}

// Brushed metal: horizontal streaks.
function paintBrushedSteel(img: CanvasImage, rng: Rng) {
  fill(img, 172);
  for (let y = 0; y < img.height; y++) {
    const v = 160 + Math.round(rng() * 30);
    for (let x = 0; x < img.width; x++) {
      const streak = Math.round(Math.sin((x / img.width) * Math.PI * 2 * 3 + y * 0.9) * 6);
      setPx(img, x, y, v + streak);
    }
  }
  noise(rng, img, 6);
}

// Bench laminate: flat, fine speckle, slightly warm.
function paintLaminate(img: CanvasImage, rng: Rng) {
  fill(img, 205);
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(rng() * img.width), y = Math.floor(rng() * img.height);
    setPx(img, x, y, 180 + Math.round(rng() * 50));
  }
  noise(rng, img, 5);
}

// Wood top: boards running left to right, each with its own shade and long
// wavy grain, with a dark line where two boards meet.
function paintWoodTop(img: CanvasImage, rng: Rng) {
  const boards = 8, bh = img.height / boards;
  for (let b = 0; b < boards; b++) {
    const shade = 196 + rng() * 34, phase = rng() * Math.PI * 2, bend = 1 + rng() * 2;
    const grain = Array.from({ length: Math.ceil(bh) + 8 }, () => (rng() - 0.5) * 34);
    const top = Math.round(b * bh), end = Math.round((b + 1) * bh);
    for (let y = top; y < end; y++) for (let x = 0; x < img.width; x++) {
      const wave = Math.sin((x / img.width) * Math.PI * 2 + phase) * bend + bend;
      const g = y - top + wave, k = Math.floor(g), f = g - k;
      setPx(img, x, y, y === top ? 118 : shade + grain[k]! * (1 - f) + grain[k + 1]! * f);
    }
  }
  noise(rng, img, 5);
}

// Rubber mat: flat, with a grid of raised round studs, each lit on its
// upper edge and dark on its lower one.
function paintRubberMat(img: CanvasImage, rng: Rng) {
  fill(img, 176);
  const d = img.width / 16, r = d * 0.32;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const dx = (x % d) - d / 2 + 0.5, dy = (y % d) - d / 2 + 0.5, q = Math.hypot(dx, dy) / r;
    if (q <= 1) setPx(img, x, y, 205 - (q > 0.6 ? (dy / r) * 45 : 0));
  }
  noise(rng, img, 8);
}

export const LAB_PAINTERS: Record<string, (img: CanvasImage, rng: Rng) => void> = {
  "sealed-concrete": paintSealedConcrete,
  "lab-tile": paintLabTile,
  "painted-wall": paintPaintedWall,
  "brushed-steel": paintBrushedSteel,
  "laminate": paintLaminate,
  "wood-top": paintWoodTop,
  "rubber-mat": paintRubberMat,
};
