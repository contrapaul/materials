// Pure parsing and formatting for inspector fields. No DOM.
import type { Vec3 } from "../../core/types";

export function degToRad(d: number): number { return d * Math.PI / 180; }
export function radToDeg(r: number): number { return r * 180 / Math.PI; }
export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Parses a finite number from a text field, or null. */
export function parseNumber(s: string): number | null {
  const n = Number(s.trim());
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
}

/** Parses "x, y, z" into a vector, or null. */
export function parseVec3(s: string): Vec3 | null {
  const parts = s.split(/[,\s]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  return [nums[0]!, nums[1]!, nums[2]!];
}

export function formatVec3(v: Vec3): string {
  return v.map((n) => round3(n)).join(", ");
}
