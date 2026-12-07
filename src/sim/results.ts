import tuning from "../../data/tuning.json";
import { heatFlow, meltedFraction, type Experiment, type Sample } from "./experiments";
import { STATE_STRIDE } from "./lattice";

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

// P4 readings.

/** Expansion: the linear expansion coefficient from the last sample, in
 *  millionths per K (growth over length over temperature rise). Null
 *  before the bar has warmed by 1 K. */
export function expansionCoefficient(exp: Experiment, samples: readonly Sample[]): number | null {
  const last = samples[samples.length - 1];
  if (!last || last.strain < 1 || !exp.specimen.length) return null;
  return (last.stress / 1000 / exp.specimen.length / last.strain) * 1e6;
}

/** Hot plate: heat flowing in from the plate and out through the cap, W. */
export function hotplateFlows(exp: Experiment): { into: number; out: number } {
  return { into: heatFlow(exp.lattice, 1), out: -heatFlow(exp.lattice, 2) };
}

/** Hot plate: thermal conductivity measured from the heat leaving through
 *  the cap, W/(m K): Q L / (A dT). Right once the bar is steady (exp.done). */
export function measuredConductivity(exp: Experiment): number | null {
  if (meltedFraction(exp.lattice) > 0) return null; // melted on the plate (P11)
  const L = exp.specimen.length;
  const lat = exp.lattice;
  let hot = 0, cold = 0, nh = 0, nc = 0;
  for (let i = 0; i < lat.n; i++) {
    const tag = lat.nodeU[i * 4 + 3];
    const t = lat.state[i * STATE_STRIDE + 9]!;
    if (tag === 1) { hot += t; nh++; } else if (tag === 2) { cold += t; nc++; }
  }
  const dT = hot / nh - cold / nc;
  if (!L || !(dT > 0)) return null;
  return (-heatFlow(lat, 2) * L) / (exp.specimen.area * dT);
}

/** Multimeter: the resistance read, ohms (Infinity: no path). */
export function meterResistance(samples: readonly Sample[]): number | null {
  return samples[samples.length - 1]?.stress ?? null;
}

/** Resistivity from a resistance, ohm metres: R A / L. */
export function resistivity(exp: Experiment, ohms: number): number {
  return (ohms * exp.specimen.area) / (exp.specimen.length ?? 1);
}

/** What the meter's display shows: the resistance, or null for "OL"
 *  (over its range, tuning.meterRange ohms). */
export function meterDisplay(ohms: number): number | null {
  return ohms > tuning.meterRange ? null : ohms;
}
