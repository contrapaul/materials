// Pure helpers for the bench panel's numeric readouts.
import type { BendExperiment } from "../sim/bend";
import type { MechanismExperiment } from "../sim/mechanisms";
import type { BridgeExperiment } from "../sim/bridge";
import { HELMET, type HelmetExperiment } from "../sim/helmet";
import { VEHICLE, type VehicleExperiment } from "../sim/vehicle";
import { FURNITURE, type FurnitureExperiment } from "../sim/furniture";
import type { BenchKind } from "../core/types";
import { SCRATCH, type ScratchExperiment } from "../sim/scratch";
import { compressiveStrength, elasticSlope } from "../training/measures";
import { impactEnergy, impactToughness, hardnessPressure, scaleReading, toVickers } from "../sim/results";
import type { Experiment, Sample } from "../sim/experiments";
import type { SmartExperiment } from "../sim/smart";
import { materialById } from "../sim/materials";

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

/** Elastic slope of a pulled bar, MPa per unit strain (elasticSlope in
 *  src/training/measures.ts: below 40% of the peak, up to the knee).
 */
export function stiffnessEstimate(samples: SampleLike[]): number | null {
  return elasticSlope(samples);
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
  /** Testbed foundation id ("sand", ...), testbed only. */
  foundation?: string;
  /** Drop weight in kg and drop height in m, drop only. */
  dropMass?: number;
  dropHeight?: number;
  /** Lay-up: the fibre id (0 for plain epoxy) and lay-up id ("0", "90", "0/90"). */
  fibreId?: number;
  layup?: string;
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
    const cs = compressiveStrength(samples);
    rows.push(["Compressive strength", cs === null ? "-" : `${fmt(cs)} MPa`]);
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
  if (kind === "hardness" && "scratch" in exp) {
    const s = (exp as ScratchExperiment).scratch;
    const cut = s.removed * SCRATCH.h ** 3 * 1e9;
    rows.push(["Load", `${fmt(s.load)} N`]);
    rows.push(["Slid", `${fmt(s.x)} mm`]);
    rows.push(["Groove width", last ? `${fmt(last.stress)} mm` : "-"]);
    rows.push(["Cut away", `${fmt(cut)} mm3`]);
    rows.push(["Status", s.status === "done" ? (s.removed ? "done" : "done, no groove") : "scratching"]);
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
  if (kind === "testbed") return testbedReadoutRows(input, exp);
  if (kind === "drop") return dropReadoutRows(input, exp);
  if (kind === "projectile") return projectileReadoutRows(input, exp);
  if (kind === "bend") return bendReadoutRows(input, exp);
  if (kind === "mechanism") return mechanismReadoutRows(input, exp);
  if (kind === "bridge") return bridgeReadoutRows(input, exp);
  if (kind === "helmet") return helmetReadoutRows(input, exp);
  if (kind === "vehicle") return vehicleReadoutRows(input, exp);
  if (kind === "furniture") return furnitureReadoutRows(input, exp);
  if (kind === "container") return containerReadoutRows(input, exp);
  if (kind === "layup") return layupReadoutRows(input);
  if (kind === "smart") return smartReadoutRows(input, exp);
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
    rows.push(["Status", meltedFraction(lat) > 0 ? "melted" : done ? "done" : "warming"]);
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

// P5 readouts (testbed, drop, container).
import { TESTBED_FOUNDATIONS } from "./options";
import { contentsVolume } from "../sim/container";
import type { TestbedExperiment, DropExperiment, ContainerExperiment, ProjectileExperiment } from "../sim/experiments";

/** Days to a readable time: "N days", or "N years" once past a year. */
export function formatDays(days: number): string {
  if (days < 365.25) return `${Math.round(days)} days`;
  const y = Number((days / 365.25).toPrecision(2));
  return `${y} ${y === 1 ? "year" : "years"}`;
}

/** Percent of ground nodes (free nodes, group 0) with damage over 0.3. */
export function crackedPercent(lattice: Lattice): number {
  let cracked = 0, ground = 0;
  for (let i = 0; i < lattice.n; i++) {
    if (lattice.nodeU[i * 4 + 1] !== 0) continue;
    ground++;
    if (lattice.state[i * STATE_STRIDE + 3]! > 0.3) cracked++;
  }
  return ground ? (cracked / ground) * 100 : 0;
}

const FOUNDATION_LABELS = new Map(TESTBED_FOUNDATIONS.map((f) => [f.id, f.label]));

export function testbedReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const t = (exp as TestbedExperiment).testbed;
  const last = input.samples[input.samples.length - 1];
  const rows: [string, string][] = [["Solver", input.solver]];
  rows.push(["Foundation", FOUNDATION_LABELS.get(input.foundation ?? "") ?? input.foundation ?? "-"]);
  rows.push(["Building pressure", `${fmt(t.pressure)} kPa`]);
  rows.push(["Settlement now", last ? `${fmt(last.stress, 2)} mm` : "-"]);
  const status = t.gaveWay ? "gave way" : t.result;
  rows.push(["Status", status]);
  rows.push(["Cracked", `${fmt(crackedPercent(exp.lattice))}%`]);
  return rows;
}

export function dropReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const d = (exp as DropExperiment).drop;
  const last = input.samples[input.samples.length - 1];
  const rows: [string, string][] = [["Solver", input.solver]];
  rows.push(["Weight", `${input.dropMass ?? 1} kg`]);
  rows.push(["Height", `${input.dropHeight ?? 0.5} m`]);
  rows.push(["Energy", `${fmt(d.energy)} J`]);
  rows.push(["Energy left", `${fmt(d.energyLeft)} J`]);
  rows.push(["Peak load", `${fmt(peakStress(input.samples))} kN`]);
  const dent = d.result === "held" && last ? last.strain : null;
  rows.push(["Dent", dent === null ? "-" : `${fmt(dent, 2)} mm`]);
  rows.push(["Status", d.result]);
  return rows;
}

export function projectileReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const p = (exp as ProjectileExperiment).projectile;
  const rows: [string, string][] = [["Solver", input.solver]];
  const absorbed = Math.max(0, p.energy - p.energyLeft);
  rows.push(["Energy absorbed", `${fmt(absorbed)} J`]);
  rows.push(["Dent depth", p.result === "flying" ? "-" : `${fmt(p.dent)} mm`]);
  rows.push(["Went through", p.result === "through" ? "yes" : "no"]);
  rows.push(["Exit speed", p.result === "through" ? `${fmt(p.exitSpeed)} m/s` : "-"]);
  rows.push(["Status", p.result]);
  return rows;
}

export function containerReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const c = (exp as ContainerExperiment).container;
  const left = contentsVolume(c);
  const rows: [string, string][] = [["Solver", input.solver]];
  rows.push(["Time", formatDays(c.time / 86400)]);
  rows.push(["Wall eaten", `${fmt(c.lost * 1000)} g`]);
  rows.push(["Contents left", `${fmt(left * 1e6)} ml`]);
  rows.push(["Holes", String(c.holes.length)]);
  rows.push(["Flow", c.flow > 0 ? `${fmt(c.flow * 1e6)} ml/s` : "-"]);
  const status = left <= 0 ? "empty" : c.flow > 0 ? "leaking" : "holding";
  rows.push(["Status", status]);
  return rows;
}

// P6 lay-up readouts (pure: samples and state in, label/value strings out).

/** Stiffness (MPa per unit strain) over the samples from 0 to 0.4% strain,
 *  least-squares slope through the origin. Null until at least two usable
 *  samples. */
export function stiffnessToStrain(samples: SampleLike[], strainLimit = 0.004): number | null {
  let sxy = 0, sxx = 0, count = 0;
  for (const s of samples) {
    if (s.strain > strainLimit) break;
    if (s.strain <= 0) continue;
    sxy += s.strain * s.stress;
    sxx += s.strain * s.strain;
    count++;
  }
  return count >= 2 && sxx > 0 ? sxy / sxx : null;
}

/** Status of a lay-up test: pulling, then broke once the load has fallen
 *  below half the peak (and still broke at the end), else done at the end. */
export function layupStatus(samples: SampleLike[], done: boolean): string {
  const peak = peakStress(samples);
  if (peak > 0) {
    const last = samples[samples.length - 1];
    if (last && last.stress < 0.5 * peak) return "broke";
  }
  return done ? "done" : "pulling";
}

export function layupReadoutRows(input: ReadoutInput): [string, string][] {
  const samples = input.samples;
  const last = samples[samples.length - 1];
  const rows: [string, string][] = [["Solver", input.solver]];
  const fibre = input.fibreId ?? 0;
  const fibreName = fibre ? materialById(fibre).name : "none (plain epoxy)";
  rows.push(["Fibre", fibreName]);
  rows.push(["Lay-up", input.layup ?? "-"]);
  rows.push(["Stress now", last ? `${fmt(last.stress)} MPa` : "-"]);
  rows.push(["Peak stress", `${fmt(peakStress(samples))} MPa`]);
  const st = stiffnessToStrain(samples);
  rows.push(["Stiffness (E)", st === null ? "-" : `${fmt(st / 1000)} GPa`]);
  rows.push(["Status", layupStatus(samples, input.done)]);
  return rows;
}

// P6 smart readouts (pure: smart state in, label/value strings out).

export function smartReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const s = (exp as SmartExperiment).smart;
  const rows: [string, string][] = [["Solver", input.solver]];
  switch (s.behaviour) {
    case "piezo":
      rows.push(["Squeeze", `${fmt(s.force ?? 0)} N`]);
      rows.push(["Stress", `${fmt(s.stress ?? 0)} kPa`]);
      rows.push(["Voltage", `${fmt(s.voltage ?? 0)} V`]);
      rows.push(["Peak voltage", `${fmt(s.peak ?? 0)} V`]);
      break;
    case "shapeMemory":
      rows.push(["Water temperature", `${fmt(s.bath ?? 0)} C`]);
      rows.push(["Wire temperature", `${fmt(s.temperature ?? 0)} C`]);
      rows.push(["Bend", `${fmt(s.angle ?? 0)} degrees`]);
      rows.push(["Recovered", `${fmt((s.recovered ?? 0) * 100)}%`]);
      break;
    case "photochromic":
      rows.push(["Lamp", s.lamp ? "on" : "off"]);
      rows.push(["Light through", `${fmt(s.light ?? 0)}%`]);
      rows.push(["Time", `${fmt(s.time)} s`]);
      break;
    case "mrFluid":
    case "erFluid":
      rows.push(["Field", s.choice]);
      rows.push(["Depth", `${fmt(s.depth ?? 0)} mm`]);
      rows.push(["Force", `${fmt(s.force ?? 0)} N`]);
      rows.push(["Yield stress", `${fmt(s.stress ?? 0)} kPa`]);
      break;
    case "thermoelectric":
      rows.push(["Plate", `${fmt(s.bath ?? 0)} C`]);
      rows.push(["Hot side", `${fmt(s.temperature ?? 0)} C`]);
      rows.push(["Temperature difference", `${fmt(s.deltaT ?? 0)} K`]);
      rows.push(["Voltage", `${fmt(s.voltage ?? 0)} V`]);
      {
        const dt = s.deltaT ?? 0;
        const v = s.voltage ?? 0;
        rows.push(["Volts per kelvin", dt > 1 ? `${fmt(v / dt)} V/K` : "-"]);
      }
      break;
  }
  rows.push(["Status", s.status || "starting"]);
  return rows;
}

/** Bending bench: deflection and load, the beam's stiffness and second
 *  moment of area, its highest load, and once the run is done the safety
 *  factor against the working load. */
export function bendReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const b = (exp as BendExperiment).bend;
  const { samples, done } = input;
  const last = samples.at(-1);
  const top = peakStress(samples);
  const k = elasticSlope(samples);
  return [
    ["Solver", input.solver],
    ["Deflection", last ? `${fmt(last.strain)} mm` : "-"],
    ["Load now", last ? `${fmt(last.stress)} N` : "-"],
    ["Stiffness", k === null ? "-" : `${fmt(k)} N/mm`],
    ["Second moment of area", `${fmt(b.I * 1e12)} mm4`],
    ["Highest load", `${fmt(top)} N`],
    ["Working load", `${fmt(b.workingLoad)} N`],
    ["Safety factor", done && top > 0 ? fmt(top / b.workingLoad) : "-"],
    ["Status", done ? "done" : "running"],
  ];
}

/** Mechanisms bench: load and effort, how far each moved, MA, VR and
 *  efficiency; a winch also says which way the drum turns. A cam reports
 *  the follower's rise and its highest rise. */
export function mechanismReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const m = (exp as MechanismExperiment).mech;
  const rows: [string, string][] = [["Solver", input.solver], ["Load", `${fmt(m.load)} N`]];
  if (m.setup.type === "cam") {
    const top = Math.max(0, ...input.samples.map((s) => s.stress));
    rows.push(["Cam turned", `${fmt(m.effortMoved)} degrees`]);
    rows.push(["Follower rise now", `${fmt(m.loadRaised)} mm`]);
    rows.push(["Highest rise", `${fmt(top)} mm`]);
  } else {
    const r = m.ratios;
    rows.push(["Effort", `${fmt(m.effort)} N`]);
    rows.push(["Effort moved", `${fmt(m.effortMoved)} mm`]);
    rows.push(["Load raised", `${fmt(m.loadRaised)} mm`]);
    rows.push(["Mechanical advantage", fmt(r.ma)]);
    rows.push(["Velocity ratio", fmt(r.vr)]);
    rows.push(["Efficiency", `${fmt(r.efficiency * 100)}%`]);
    if (m.setup.type === "gears" || m.setup.type === "belt") rows.push(["Drum turns", r.sameDirection ? "same way as the crank" : "the other way from the crank"]);
  }
  rows.push(["Status", m.status]);
  return rows;
}

/** Helmet scene: the worst deceleration the head took against the limit and
 *  against the same drop bare-headed, how far it took to stop, and how it
 *  went. */
export function helmetReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const s = (exp as HelmetExperiment).helmet;
  const stopped = s.result === "stopped";
  return [
    ["Solver", input.solver],
    ["Helmet mass", `${fmt(s.mass)} g`],
    ["Landing speed", `${fmt(Math.sqrt((2 * s.energy) / HELMET.head.mass))} m/s`],
    ["Peak on the head", `${fmt(s.peak, 3)} g-force`],
    ["Safety limit", `${HELMET.limit} g-force`],
    ["With no helmet", `${fmt(s.bare, 3)} g-force`],
    ["Stopping distance", `${fmt(s.stopping)} mm`],
    ["Status", !stopped ? (s.stopping > 0 ? "stopping the head" : "ready to drop") : `${s.peak <= HELMET.limit ? "under the limit" : "over the limit"}${s.bottomed ? ", crushed right through" : ""}`],
  ];
}

/** Vehicle scene: the worst deceleration of the cabin against the limit, how
 *  much of the cabin is left, how far it took to stop, and the verdict. The
 *  driver needs both: a stop gentle enough and room to sit in. */
export function vehicleReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const s = (exp as VehicleExperiment).vehicle;
  const faults = [
    s.peak > VEHICLE.limit ? "stopped too hard" : "",
    s.intrusion > VEHICLE.space ? "cabin crushed" : "",
  ].filter(Boolean);
  return [
    ["Solver", input.solver],
    ["Body mass", `${fmt(s.shellMass)} kg`],
    ["Car mass", `${fmt(s.mass)} kg`],
    ["Peak on the driver", `${fmt(s.peak, 3)} g-force`],
    ["Limit", `${VEHICLE.limit} g-force`],
    ["Cabin length lost", `${fmt(s.intrusion * 100, 2)}% (limit ${VEHICLE.space * 100}%)`],
    ["Stopping distance", `${fmt(s.stopping)} mm`],
    ["Status", s.result === "driving" ? (s.stopping > 0 ? "crumpling" : "ready to drive") : faults.length ? faults.join(", ") : "driver survives"],
  ];
}

/** Furniture scene: what the chair weighs and costs, who is on it, how far
 *  the seat has moved, and whether it held. */
export function furnitureReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const s = (exp as FurnitureExperiment).furniture;
  const broke = s.result === "collapsed";
  const status = { sitting: "sitting down", moving: "on the chair", rising: "sitter growing", held: s.rising ? "held the most this rig can load" : s.moved > FURNITURE.wobble ? "holds, but wobbly" : "holds", collapsed: "collapsed" };
  return [
    ["Solver", input.solver],
    ["Chair mass", `${fmt(s.mass)} kg`],
    ["Material cost", `$${fmt(s.cost)}`],
    [s.rising ? (broke ? "Load that broke it" : "Load now") : "Sitter", `${fmt(s.load)} kg`],
    ["Load per kg of chair", `${fmt(s.load / s.mass)} kg`],
    ["Seat moved", `${fmt(s.moved)} mm (wobbly over ${FURNITURE.wobble})`],
    ["Status", input.samples.length ? status[s.result] : "ready to sit"],
  ];
}

const BRIDGE_STATUS = { loading: "loading the cart", rolling: "rolling across", crossed: "made it across", rising: "load rising", held: "held the most this rig can load", collapsed: "collapsed" };

/** Bridge scene: the bridge's mass and the load, where the cart is, how
 *  far it has sunk now and at worst, the load for each gram of bridge, and
 *  how the crossing went. With a rising load: the load now, or the one
 *  that broke it, and no cart position. */
export function bridgeReadoutRows(input: ReadoutInput, exp: Experiment): [string, string][] {
  const b = (exp as BridgeExperiment).bridge;
  const last = input.samples[input.samples.length - 1];
  return [
    ["Solver", input.solver],
    ["Design", b.design.label],
    ["Bridge mass", `${fmt(b.mass)} g`],
    [b.rising && b.result === "collapsed" ? "Broke at" : "Load", `${fmt(b.load)} kg`],
    ["Load per gram of bridge", `${fmt((b.load * 1000) / b.mass)} g`],
    ...(b.rising ? [] : [["Cart at", `${fmt(last?.strain ?? 0)} mm`] as [string, string]]),
    ["Sag now", `${fmt((b.rising ? last?.strain : last?.stress) ?? 0)} mm`],
    ["Deepest sag", `${fmt(b.sink)} mm`],
    ["Status", BRIDGE_STATUS[b.result]],
  ];
}
