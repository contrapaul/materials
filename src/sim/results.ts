import tuning from "../../data/tuning.json";
import type { Experiment, Sample } from "./experiments";

// The result numbers each rig reports, from its samples. Pure: the bench
// panels and the calibration tests both use these, so the numbers a player
// sees are the numbers the tests check. Sample units per rig are in
// SAMPLE_UNITS (experiments.ts).

/** Area under the curve (trapezoids). For the impact rig (kN against mm)
 *  this is the energy absorbed in joules. */
export function areaUnder(samples: readonly Sample[]): number {
  let a = 0;
  for (let i = 1; i < samples.length; i++) {
    const p = samples[i - 1]!, q = samples[i]!;
    a += 0.5 * (p.stress + q.stress) * (q.strain - p.strain);
  }
  return a;
}

/** Highest y value seen (MPa, kN or N by rig), 0 when empty. */
export function peak(samples: readonly Sample[]): number {
  let m = 0;
  for (const s of samples) if (s.stress > m) m = s.stress;
  return m;
}

/** Impact: energy absorbed, J. */
export function impactEnergy(samples: readonly Sample[]): number {
  return areaUnder(samples);
}

/** Impact: energy per area of the bar behind the notch, kJ/m2 (how Charpy
 *  results are often compared across specimen sizes). */
export function impactToughness(exp: Experiment, samples: readonly Sample[]): number {
  return impactEnergy(samples) / exp.specimen.area / 1000;
}

/** Hardness: the highest mean pressure under the indenter, MPa. */
export function hardnessPressure(samples: readonly Sample[]): number {
  return peak(samples);
}

/** An indentation pressure in MPa as a Vickers-style number (kgf per mm2).
 *  The lattice's flat indenter reads about half the handbook Vickers number
 *  of every metal in the table, so tuning.hardnessFactor (set from mild
 *  steel at 130 HV) scales it, as kFactor scales stiffness. */
export function toVickers(mpa: number): number {
  return (mpa * tuning.hardnessFactor) / 9.80665;
}

/** Scale: the reading once settled, from the last sample. Null before any. */
export function scaleReading(exp: Experiment, samples: readonly Sample[]): { weight: number; mass: number; density: number } | null {
  const last = samples[samples.length - 1];
  if (!last) return null;
  const weight = last.stress; // N
  const mass = weight / tuning.gravity; // kg
  return { weight, mass, density: mass / exp.specimen.volume };
}

/** The y value where the curve first reaches x (interpolated), or null if
 *  it never does. The press reports its stress at 2% strain: single
 *  samples wobble, so a peak is a poor reading of compressive strength. */
export function stressAt(samples: readonly Sample[], x: number): number | null {
  for (let i = 1; i < samples.length; i++) {
    const p = samples[i - 1]!, q = samples[i]!;
    if (p.strain <= x && q.strain >= x) {
      const t = q.strain === p.strain ? 1 : (x - p.strain) / (q.strain - p.strain);
      return p.stress + t * (q.stress - p.stress);
    }
  }
  return null;
}
