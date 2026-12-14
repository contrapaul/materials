import shape from "../../data/curves.json";
import type { Material } from "./materials";

// The curves the mechanical benches read. A spring lattice cannot give the
// right stiffness, strength, ductility, toughness and hardness for every
// material at once (PLAN.md 3.6), so the readings come from each material's
// own curve, built from its table values, and the lattice only shows the
// specimen moving and breaking. Pure: no DOM, tested headless.
//
// knots: the x values where a curve has a corner or a break, in order. A
// rig reads them exactly (see curveReader in experiments.ts), so a peak or
// a break between two readings is never missed.

/** Standard gravity: Vickers numbers are kgf per mm2, pressures MPa. */
export const KGF = 9.80665;

/** Plastic strain at which a yield strength is read (the 0.2% offset). */
const OFFSET = 0.002;

export interface TensileCurve {
  /** Engineering stress, MPa, at an engineering strain. 0 once broken. */
  stress(strain: number): number;
  /** Total strain at the break. */
  breakStrain: number;
  knots: number[];
}

/** Elastic, then work hardening to the tensile strength, a neck down to
 *  the fracture stress, then the break, at a plastic strain of the table's
 *  elongation. The hardening starts a little under the yield strength so
 *  the 0.2% offset yield (how the table's yield is defined) lands on it. A
 *  material with no elongation is brittle: a straight line to its tensile
 *  strength. */
export function tensileCurve(m: Material): TensileCurve {
  const E = m.E * 1e3;
  if (m.elongation === 0) {
    const b = m.uts / E;
    return { stress: (e) => (e <= b ? E * Math.max(0, e) : 0), breakStrain: b, knots: [b] };
  }
  const el = m.elongation;
  const eu = shape.uniform * el;
  const top = Math.max(m.uts, m.yield);
  const frac = Math.min(top, Math.max(m.yield, shape.fracture * top));
  const rise = (p: number) => 1 - (1 - Math.min(1, p / eu)) ** 2;
  const f = rise(OFFSET);
  const s0 = f < 1 ? (m.yield - top * f) / (1 - f) : m.yield; // where hardening starts
  const ey = s0 / E;
  const stress = (e: number) => {
    if (e <= ey) return E * Math.max(0, e);
    const p = e - ey;
    if (p <= eu) return s0 + (top - s0) * rise(p);
    if (p <= el) return top - (top - frac) * ((p - eu) / (el - eu)) ** 2;
    return 0;
  };
  return { stress, breakStrain: ey + el, knots: [ey, ey + el] };
}

export interface CompressCurve {
  /** Engineering stress, MPa, at a squash (strain, positive). */
  stress(strain: number): number;
  /** Strain at which a brittle block crushes; null for one that squashes. */
  crushStrain: number | null;
  knots: number[];
}

/** Brittle blocks: a straight line to the compressive strength, then the
 *  load falls away. The rest: elastic to the compressive strength, then a
 *  flow stress that rises slowly as the block squashes. */
export function compressCurve(m: Material): CompressCurve {
  const E = m.E * 1e3;
  const ec = m.compressive / E;
  if (m.compressiveBrittle) {
    const end = ec * (1 + shape.crushFall);
    const stress = (e: number) =>
      e <= ec ? E * Math.max(0, e) : e < end ? m.compressive * (end - e) / (end - ec) : 0;
    return { stress, crushStrain: ec, knots: [ec, end] };
  }
  const stress = (e: number) =>
    e <= ec ? E * Math.max(0, e) : m.compressive * (1 + shape.compressHardening * (e - ec));
  return { stress, crushStrain: null, knots: ec < 0.02 ? [ec, 0.02] : [ec] };
}

/** A notched bar on two supports, metres: span between the supports,
 *  width of the bar, ligament (its depth behind the notch). */
export interface ImpactGeometry {
  span: number;
  width: number;
  ligament: number;
}

export interface ImpactCurve {
  /** Striker load, N, at a travel in metres. */
  load(travel: number): number;
  /** Travel where the load has fallen to nothing, m. */
  end: number;
  knots: number[];
}

/** Load against travel for the impact bench, with the table's Charpy
 *  energy as its area. The load climbs at the bar's bending stiffness to a
 *  peak (the notched bar's limit load, or less if the bar breaks while
 *  still elastic), then falls in a straight line to nothing. */
export function impactCurve(m: Material, g: ImpactGeometry): ImpactCurve {
  const J = m.impact ?? 0;
  const I = (g.width * g.ligament ** 3) / 12;
  const k = (48 * m.E * 1e9 * I) / g.span ** 3;
  const flow = ((m.yield + m.uts) / 2) * 1e6;
  const limit = (shape.impactConstraint * flow * g.width * g.ligament ** 2) / g.span;
  const r = shape.impactFall;
  let P: number, d1: number, d2: number;
  const elastic = () => {
    P = Math.sqrt((2 * k * J) / (1 + r));
    d1 = P / k;
    d2 = r * d1;
  };
  if (J <= (limit * limit * (1 + r)) / (2 * k)) elastic();
  else {
    P = Math.max(limit, (2 * J) / shape.impactMaxTravel);
    d1 = P / k;
    d2 = (2 * J) / P - d1;
    if (d2 < r * d1) elastic();
  }
  const peak = P!, a = d1!, b = d2!;
  const load = (x: number) => (x <= 0 ? 0 : x <= a ? peak * x / a : x < a + b ? peak * (a + b - x) / b : 0);
  return { load, end: a + b, knots: [a, a + b] };
}

export interface HardnessCurve {
  /** Mean pressure under the indenter, MPa, at a depth in metres. */
  pressure(depth: number): number;
  knots: number[];
}

/** The indenter's pressure climbs over the first part of its travel and
 *  levels off at the material's Vickers hardness (as MPa). */
export function hardnessCurve(m: Material, maxDepth: number): HardnessCurve {
  const p = (m.hardness ?? 0) * KGF;
  const rise = shape.hardnessRise * maxDepth;
  return { pressure: (d) => p * Math.min(1, Math.max(0, d) / rise), knots: [rise] };
}
