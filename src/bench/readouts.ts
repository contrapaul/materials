// Pure helpers for the bench panel's numeric readouts.
import type { BenchKind } from "../core/types";
import { impactEnergy, impactToughness, hardnessPressure, scaleReading, stressAt, toVickers } from "../sim/results";
import type { Experiment, Sample } from "../sim/experiments";

export interface SampleLike {
  strain: number;
  stress: number;
}

/** Highest stress seen, MPa. */
export function peakStress(samples: SampleLike[]): number {
  let m = 0;
  for (const s of samples) if (s.stress > m) m = s.stress;
  return m;
}

/** Strain where the stress first falls below a tenth of the peak after
 *  the peak, or null while the specimen still carries load. */
export function strainAtBreak(samples: SampleLike[]): number | null {
  const peak = peakStress(samples);
  if (peak <= 0) return null;
  let seenPeak = false;
  for (const s of samples) {
    if (s.stress >= peak) seenPeak = true;
    else if (seenPeak && s.stress < 0.1 * peak) return s.strain;
  }
  return null;
}

/**
 * Stiffness (Young's modulus) estimate, MPa per unit strain: a least-squares
 * slope through the origin over the samples below 40% of the peak stress,
 * where every material in the table is still elastic. Null until there are
 * at least two such samples with strain above zero.
 */
export function stiffnessEstimate(samples: SampleLike[]): number | null {
  const limit = 0.4 * peakStress(samples);
  let sxy = 0, sxx = 0, count = 0;
  for (const s of samples) {
    if (s.stress > limit) break;
    if (s.strain <= 0) continue;
    sxy += s.strain * s.stress;
    sxx += s.strain * s.strain;
    count++;
  }
  return count >= 2 && sxx > 0 ? sxy / sxx : null;
}

/** 2 significant figures by default (PLAN.md 3.4); scale keeps 3 for mass and density. */
export function fmt(v: number, figs = 2): string {
  return Number(v.toPrecision(figs)).toLocaleString();
}

export interface ReadoutInput {
  kind: BenchKind;
  samples: Sample[];
  area: number;   // m2, what the stress is measured over
  volume: number; // m3
  done: boolean;
  solver: string; // "WebGPU" | "CPU" | "starting"
}

// The per-kind stat rows. Pure: samples in, label/value strings out.
export function readoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const { kind, samples, done, solver } = input;
  const last = samples[samples.length - 1];
  const rows: [string, string][] = [["Solver", solver]];
  const status = (label: string) => rows.push(["Status", done ? "done" : label]);

  if (kind === "tensile") {
    rows.push(["Strain", last ? `${fmt(last.strain * 100)}%` : "-"]);
    rows.push(["Stress now", last ? `${fmt(last.stress)} MPa` : "-"]);
    rows.push(["Peak stress", `${fmt(peakStress(samples))} MPa`]);
    const breakStrain = strainAtBreak(samples);
    rows.push(["Strain at break", breakStrain === null ? "-" : `${fmt(breakStrain * 100)}%`]);
    const st = stiffnessEstimate(samples);
    rows.push(["Stiffness (E)", st === null ? "-" : `${fmt(st / 1000)} GPa`]);
    if (done) rows.push(["Status", "done"]);
    return rows;
  }
  if (kind === "press") {
    rows.push(["Strain", last ? `${fmt(last.strain * 100)}%` : "-"]);
    rows.push(["Stress now", last ? `${fmt(last.stress)} MPa` : "-"]);
    const at2 = stressAt(samples, 0.02);
    rows.push(["Stress at 2%", at2 === null ? "-" : `${fmt(at2)} MPa`]);
    // Brittle blocks crush before 2% strain, so the peak is their strength.
    rows.push(["Peak stress", `${fmt(peakStress(samples))} MPa`]);
    status("running");
    return rows;
  }
  if (kind === "impact") {
    rows.push(["Travel", last ? `${fmt(last.strain)} mm` : "-"]);
    rows.push(["Load now", last ? `${fmt(last.stress)} kN` : "-"]);
    rows.push(["Peak load", `${fmt(peakStress(samples))} kN`]);
    rows.push(["Energy absorbed", `${fmt(impactEnergy(samples))} J`]);
    rows.push(["Toughness", `${fmt(impactToughness(exp, samples))} kJ/m2`]);
    status("running");
    return rows;
  }
  if (kind === "hardness") {
    rows.push(["Depth", last ? `${fmt(last.strain)} mm` : "-"]);
    rows.push(["Pressure now", last ? `${fmt(last.stress)} MPa` : "-"]);
    rows.push(["Hardness", `${fmt(toVickers(hardnessPressure(samples)))} HV`]);
    status("running");
    return rows;
  }
  // scale
  const r = scaleReading(exp, samples);
  rows.push(["Mass", r ? `${fmt(r.mass * 1000, 3)} g` : "-"]);
  rows.push(["Weight", r ? `${fmt(r.weight)} N` : "-"]);
  rows.push(["Volume", `${fmt(input.volume * 1e6)} cm3`]);
  rows.push(["Density", r ? `${fmt(r.density, 3)} kg/m3` : "-"]);
  status("settling");
  return rows;
}
