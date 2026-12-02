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

/** Swing angle of a pendulum arm (about x, in the z-y plane) so its tip sits
 *  at the target edge y, given the pivot y and arm length. Returns 0 when the
 *  target is at or above the pivot. */
export function armAngle(pivotY: number, edgeY: number, armLength: number): number {
  const cos = (pivotY - edgeY) / armLength;
  if (cos >= 1) return 0;
  if (cos <= -1) return Math.PI;
  return Math.acos(cos);
}
