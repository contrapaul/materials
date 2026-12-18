// Pure display maths for the rig view. No three.js, no DOM.

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`bad colour ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Blend base -> hot by utilisation (0 = cold, 1 = yielding), then darken by damage. */
export function instanceColour(baseHex: string, hotHex: string, utilisation: number, damage: number): string {
  const [r, g, b] = blendColourRgb(hexToRgb(baseHex), hexToRgb(hotHex), utilisation, damage);
  return rgbToHex(r, g, b);
}

/** Per-axis cube scale in lattice units. spacings = current distances to the +x, +y, +z neighbours
 *  (or 1 when a neighbour is missing). Broken nodes shrink. */
export function instanceScale(spacings: [number, number, number], broken: boolean, brokenScale: number): [number, number, number] {
  const f = broken ? brokenScale : 1;
  return spacings.map((s) => Math.max(0.05, s) * f) as [number, number, number];
}

/** A node is broken when it had bonds and has none left. */
export function isBroken(initialBondCount: number, liveBonds: number): boolean {
  return initialBondCount > 0 && liveBonds === 0;
}

/** Blend base -> hot by utilisation, then darken by damage. No allocation beyond the returned triple. */
export function blendColourRgb(
  [br, bg, bb]: [number, number, number],
  [hr, hg, hb]: [number, number, number],
  utilisation: number, damage: number,
): [number, number, number] {
  const u = Math.max(0, Math.min(1, utilisation));
  const d = Math.max(0, Math.min(1, damage));
  const darken = 1 - 0.6 * d;
  return [(br + (hr - br) * u) * darken, (bg + (hg - bg) * u) * darken, (bb + (hb - bb) * u) * darken];
}

/** Same as instanceColour but returns the three 0..1 channels, no allocation. */
export function instanceColourRgb(baseHex: string, hotHex: string, utilisation: number, damage: number): [number, number, number] {
  return blendColourRgb(hexToRgb(baseHex), hexToRgb(hotHex), utilisation, damage);
}

/** Mean of an array of numbers (0 when empty). */
export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

// P4 heat rigs: temperature colour, thermal camera, puddle placement.

export interface HeatStop { t: number; colour: string | null }

/** Temperature colour: below the first stop, the base material colour;
 *  then a linear blend toward the glow colours. Stops must be sorted by t
 *  and the first colour may be null (meaning: keep the base). */
export function temperatureColourRgb(
  base: [number, number, number],
  tempC: number,
  stops: readonly HeatStop[],
): [number, number, number] {
  if (stops.length === 0) return base;
  if (tempC <= stops[0]!.t) return base;
  for (let i = 1; i < stops.length; i++) {
    const s = stops[i]!;
    if (tempC <= s.t) {
      const p = stops[i - 1]!;
      const pRgb = p.colour === null ? base : hexToRgb(p.colour);
      const sRgb = s.colour === null ? base : hexToRgb(s.colour);
      const f = s.t === p.t ? 1 : (tempC - p.t) / (s.t - p.t);
      return [
        pRgb[0] + (sRgb[0] - pRgb[0]) * f,
        pRgb[1] + (sRgb[1] - pRgb[1]) * f,
        pRgb[2] + (sRgb[2] - pRgb[2]) * f,
      ];
    }
  }
  const last = stops[stops.length - 1]!;
  return last.colour === null ? base : hexToRgb(last.colour);
}

/** Thermal camera: 0 at the cold end, 1 at the hot end, mapped to a blue -> red ramp. */
export function thermalColourRgb(
  t: number,
  coldT: number,
  hotT: number,
  coldHex: string,
  hotHex: string,
): [number, number, number] {
  const span = hotT - coldT;
  let f = span > 0 ? (t - coldT) / span : 0;
  f = Math.max(0, Math.min(1, f));
  const cold = hexToRgb(coldHex);
  const hot = hexToRgb(hotHex);
  return [cold[0] + (hot[0] - cold[0]) * f, cold[1] + (hot[1] - cold[1]) * f, cold[2] + (hot[2] - cold[2]) * f];
}

/** Melted node: dropped to the hearth (y = 0) and spread outward from the
 *  block's centre by the given factor. x and z keep their cell offsets. */
export function puddlePosition(
  x: number, _y: number, z: number,
  centreX: number, centreZ: number,
  spread: number,
): [number, number, number] {
  return [centreX + (x - centreX) * spread, 0, centreZ + (z - centreZ) * spread];
}

// P5 container maths.

/** Blend the contents' colour toward the rust colour by how much of the
 *  wall has been eaten (fraction of starting wall mass, capped at 1). */
export function tintContents(
  colourHex: string,
  rustHex: string,
  fraction: number,
): [number, number, number] {
  const f = Math.max(0, Math.min(1, fraction));
  return blendColourRgb(hexToRgb(colourHex), hexToRgb(rustHex), f, 0);
}

/** How much of the wall has been eaten: lost over the starting mass, clamped. */
export function eatenFraction(lost: number, startingMass: number): number {
  if (!(startingMass > 0)) return 0;
  return Math.max(0, Math.min(1, lost / startingMass));
}

/** Cubes to spawn this frame from the current flow. 1 m3 of contents is
 *  spread over 4e6 visual cubes: at 1.2e-5 m3/s and 1/60 s that is about
 *  1 cube a frame. Never negative. */
export function streamSpawnCount(flow: number, dt: number): number {
  if (flow <= 0 || dt <= 0) return 0;
  return Math.round(flow * dt * 4e6);
}

/** Keep at most max cubes alive, dropping the oldest. */
export function capStream<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  return items.slice(items.length - max);
}

// P6 smart rig maths.

/** Tint the water from blue toward warm by the bath temperature (20 to 90 C). */
export function waterTintRgb(baseHex: string, warmHex: string, bath: number): [number, number, number] {
  const f = Math.max(0, Math.min(1, (bath - 20) / 70));
  return blendColourRgb(hexToRgb(baseHex), hexToRgb(warmHex), f, 0);
}

/** Tint the lens from its colour toward dark grey by darkness (0 clear, 1 dark). */
export function lensTintRgb(baseHex: string, darkHex: string, darkness: number): [number, number, number] {
  return blendColourRgb(hexToRgb(baseHex), hexToRgb(darkHex), Math.max(0, Math.min(1, darkness)), 0);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Spike { x: number; z: number; h: number }

/** Spikes standing on a surface of width x depth, capped at maxCount, placed by a seeded PRNG.
 *  Same seed gives the same layout. */
export function spikeLayout(
  seed: number,
  desiredCount: number,
  width: number,
  depth: number,
  heightMin: number,
  heightMax: number,
  maxCount = 12,
): Spike[] {
  const count = Math.max(0, Math.min(desiredCount, maxCount));
  const rand = mulberry32(seed);
  const spikes: Spike[] = [];
  for (let i = 0; i < count; i++) {
    spikes.push({
      x: rand() * width,
      z: rand() * depth,
      h: heightMin + rand() * (heightMax - heightMin),
    });
  }
  return spikes;
}

// P11 voxel turn: best-fit rotation of a node's live bonds from rest to now.

/** Newton (Higham) iterations to pull the correlation matrix onto SO(3).
 *  Four is enough for the small strains a lattice sees (decides: measured by
 *  the 30-degree tests below; a stretch of 1.5 converges in three). */
const TURN_ITERS = 4;
const TURN_EPS = 1e-12;
const TURN_TOL = 1e-10;

/** Best-fit rotation (orthogonal Procrustes / shape matching) of a node's
 *  live bonds, as a unit quaternion [x, y, z, w]. `now` and `rest` are the 18
 *  bond vectors in lattice SLOTS order (3 floats each); a broken or missing
 *  bond is the zero vector in `now`. The rotation R best matches R*rest_i to
 *  now_i is the rotation part of M = sum now_i * rest_i^T. With fewer than 3
 *  live bonds the fit is under-determined, so `prev` is kept. Writes into
 *  `out` and returns it (no allocation, safe to call from the draw loop). */
export function fitTurn(
  now: ArrayLike<number>,
  rest: ArrayLike<number>,
  prev: readonly [number, number, number, number],
  out: [number, number, number, number],
): [number, number, number, number] {
  // Accumulate M and count live bonds in one pass over the slots.
  let m00 = 0, m01 = 0, m02 = 0, m10 = 0, m11 = 0, m12 = 0, m20 = 0, m21 = 0, m22 = 0;
  let live = 0;
  for (let s = 0; s < 54; s += 3) {
    const nx = now[s]!, ny = now[s + 1]!, nz = now[s + 2]!;
    if (nx * nx + ny * ny + nz * nz <= TURN_EPS) continue;
    live++;
    const rx = rest[s]!, ry = rest[s + 1]!, rz = rest[s + 2]!;
    m00 += nx * rx; m01 += nx * ry; m02 += nx * rz;
    m10 += ny * rx; m11 += ny * ry; m12 += ny * rz;
    m20 += nz * rx; m21 += nz * ry; m22 += nz * rz;
  }
  if (live < 3) {
    out[0] = prev[0]; out[1] = prev[1]; out[2] = prev[2]; out[3] = prev[3];
    return out;
  }
  // Scale so the mean column length is ~1, which makes Newton converge fast.
  const frob = Math.hypot(m00, m01, m02, m10, m11, m12, m20, m21, m22);
  if (frob < TURN_EPS) {
    out[0] = prev[0]; out[1] = prev[1]; out[2] = prev[2]; out[3] = prev[3];
    return out;
  }
  const k = Math.sqrt(3) / frob;
  let a = m00 * k, b = m01 * k, c = m02 * k;
  let d = m10 * k, e = m11 * k, f = m12 * k;
  let g = m20 * k, h = m21 * k, i = m22 * k;
  // X <- 0.5 (X + X^-T); X^-T = cof(X)/det. Converges to the rotation factor.
  // Stop early once the update is tiny: most frames the material is near-rigid
  // and it is already at the rotation after the first step.
  for (let n = 0; n < TURN_ITERS; n++) {
    const c00 = e * i - f * h, c01 = f * g - d * i, c02 = d * h - e * g;
    const c10 = c * h - b * i, c11 = a * i - c * g, c12 = b * g - a * h;
    const c20 = b * f - c * e, c21 = c * d - a * f, c22 = a * e - b * d;
    const det = a * c00 + b * c01 + c * c02;
    if (!(Math.abs(det) > TURN_EPS)) break;
    const id = 1 / det;
    const na = 0.5 * (a + c00 * id), nb = 0.5 * (b + c01 * id), nc = 0.5 * (c + c02 * id);
    const nd = 0.5 * (d + c10 * id), ne = 0.5 * (e + c11 * id), nf = 0.5 * (f + c12 * id);
    const ng = 0.5 * (g + c20 * id), nh = 0.5 * (h + c21 * id), ni = 0.5 * (i + c22 * id);
    const da = na - a, db = nb - b, dc = nc - c, dd = nd - d, de = ne - e, df = nf - f,
      dg = ng - g, dh = nh - h, di = ni - i;
    a = na; b = nb; c = nc; d = nd; e = ne; f = nf; g = ng; h = nh; i = ni;
    if (da * da + db * db + dc * dc + dd * dd + de * de + df * df + dg * dg + dh * dh + di * di < TURN_TOL) break;
  }
  // Rotation matrix [a b c; d e f; g h i] -> unit quaternion.
  const tr = a + e + i;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1.0);
    w = 0.25 / s; x = (h - f) * s; y = (c - g) * s; z = (d - b) * s;
  } else if (a > e && a > i) {
    const s = 2.0 * Math.sqrt(1.0 + a - e - i); w = (h - f) / s; x = 0.25 * s; y = (b + d) / s; z = (c + g) / s;
  } else if (e > i) {
    const s = 2.0 * Math.sqrt(1.0 + e - a - i); w = (c - g) / s; x = (b + d) / s; y = 0.25 * s; z = (f + h) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + i - a - e); w = (d - b) / s; x = (c + g) / s; y = (f + h) / s; z = 0.25 * s;
  }
  const n = Math.hypot(x, y, z, w) || 1;
  out[0] = x / n; out[1] = y / n; out[2] = z / n; out[3] = w / n;
  return out;
}

/** How much a voxel at temp (C) lights itself (G7): none below start, rising
 *  to strength at full and staying there. */
export function glowAmount(temp: number, start: number, full: number, strength: number): number {
  if (!(temp > start)) return 0;
  return strength * Math.min(1, (temp - start) / Math.max(1e-6, full - start));
}
