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
  /** The furnace temperature setting, C (furnace only). */
  furnaceT?: number;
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
  if (kind === "furnace" || kind === "expansion" || kind === "hotplate" || kind === "multimeter") {
    return heatReadoutRows(input as HeatReadoutInput, exp);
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


// P4 heat and electrics readouts.
import { expansionCoefficient, hotplateFlows, measuredConductivity, meterDisplay, resistivity } from "../sim/results";
import { meltedFraction, layerTemperature } from "../sim/experiments";
import { MAT_STRIDE, STATE_STRIDE, type Lattice } from "../sim/lattice";

// Bath is fixed by the rig (see P4 card); hardcoded here so the readout does not
// depend on closure state.
const BATH_T = 100;

/** Resistance in ohms with an SI-ish unit prefix, 2 significant figures. */
export function formatResistance(ohms: number): string {
  const a = Math.abs(ohms);
  if (a >= 1e6) return `${fmt(ohms / 1e6)} Mohm`;
  if (a >= 1e3) return `${fmt(ohms / 1e3)} kohm`;
  if (a >= 1) return `${fmt(ohms)} ohm`;
  if (a >= 1e-3) return `${fmt(ohms * 1e3)} mohm`;
  return `${fmt(ohms * 1e6)} uohm`;
}

/** Highest node temperature in the lattice, C. */
export function surfaceTemperature(lattice: Lattice): number {
  let m = -Infinity;
  for (let i = 0; i < lattice.n; i++) {
    const t = lattice.state[i * STATE_STRIDE + 9]!;
    if (t > m) m = t;
  }
  return m;
}

/** The melting point of the first node's material, C, or null for none. */
export function meltPoint(lattice: Lattice): number | null {
  if (!lattice.n) return null;
  const id = lattice.nodeU[0]!;
  const melt = lattice.mats[id * MAT_STRIDE + 9]!;
  return melt >= 1e9 ? null : melt;
}

/** Row index along y at fraction f (0 to 1) of the bar height. */
export function layerIndex(ny: number, f: number): number {
  return Math.round((ny - 1) * f);
}

export interface HeatReadoutInput extends ReadoutInput {
  /** The furnace temperature setting, C. */
  furnaceT?: number;
}

/** The per-kind stat rows for the P4 heat and electrics rigs. Pure: lattice
 *  and samples in, label/value strings out. */
export function heatReadoutRows(input: HeatReadoutInput, exp: Experiment): [string, string][] {
  const { kind, samples, done, solver } = input;
  const last = samples[samples.length - 1];
  const rows: [string, string][] = [["Solver", solver]];
  const lat = exp.lattice;

  if (kind === "furnace") {
    const melt = meltPoint(lat);
    const melted = meltedFraction(lat);
    rows.push(["Furnace temperature", input.furnaceT ? `${input.furnaceT} C` : "-"]);
    rows.push(["Core temperature", last ? `${fmt(last.stress)} C` : "-"]);
    rows.push(["Surface temperature", `${fmt(surfaceTemperature(lat))} C`]);
    rows.push(["Melting point", melt === null ? "none" : `${fmt(melt)} C`]);
    rows.push(["Melted", `${fmt(melted * 100)}%`]);
    const t = last ? last.strain : 0;
    rows.push(["Time", t >= 120 ? `${fmt(t / 60)} min` : `${fmt(t)} s`]);
    let status = "heating";
    if (melted > 0) status = melted >= 1 ? "melted" : "melting";
    else if (done) status = "steady";
    rows.push(["Status", status]);
    return rows;
  }

  if (kind === "expansion") {
    const coeff = expansionCoefficient(exp, samples);
    rows.push(["Bath temperature", `${BATH_T} C`]);
    rows.push(["Bar temperature rise", last ? `${fmt(last.strain)} K` : "-"]);
    rows.push(["Growth", last ? `${fmt(last.stress, 3)} mm` : "-"]);
    rows.push(["Measured expansion", coeff === null ? "-" : `${fmt(coeff)} x 10^-6 /K`]);
    rows.push(["Status", done ? "done" : "warming"]);
    return rows;
  }

  if (kind === "hotplate") {
    let nyMax = -1;
    for (let i = 0; i < lat.n; i++) { const y = lat.cell[i * 3 + 1]!; if (y > nyMax) nyMax = y; }
    const ny = nyMax + 1;
    const q = hotplateFlows(exp);
    for (const [f, label] of [[0.25, "Thermometer 1/4"], [0.5, "Thermometer 1/2"], [0.75, "Thermometer 3/4"]] as const) {
      rows.push([label, `${fmt(layerTemperature(lat, 1, layerIndex(ny, f)))} C`]);
    }
    rows.push(["Heat flow in", `${fmt(q.into)} W`]);
    rows.push(["Heat flow out", `${fmt(q.out)} W`]);
    const kc = done ? measuredConductivity(exp) : null;
    rows.push(["Measured conductivity", kc === null ? "-" : `${fmt(kc)} W/(m K)`]);
    rows.push(["Time", last ? `${fmt(last.strain)} s` : "-"]);
    rows.push(["Status", done ? "done" : "warming"]);
    return rows;
  }

  if (kind === "multimeter") {
    const ohms = samples[samples.length - 1]?.stress ?? null;
    const disp = ohms === null ? null : meterDisplay(ohms);
    rows.push(["Resistance", disp === null ? "OL" : formatResistance(disp)]);
    const len = exp.specimen.length ?? 0;
    rows.push(["Length", `${fmt(len * 100)} cm`]);
    rows.push(["Area", `${fmt(exp.specimen.area * 1e4)} cm2`]);
    if (ohms !== null && disp !== null) {
      const rho = resistivity(exp, ohms);
      rows.push(["Resistivity", `${rho.toExponential(1)} ohm m`]);
    } else {
      rows.push(["Resistivity", "-"]);
    }
    rows.push(["Status", done ? "done" : "starting"]);
    return rows;
  }

  return rows;
}
