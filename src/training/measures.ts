import type { BendExperiment } from "../sim/bend";
import type { MechanismExperiment } from "../sim/mechanisms";
import type { BridgeExperiment } from "../sim/bridge";
import type { HelmetExperiment } from "../sim/helmet";
import type { VehicleExperiment } from "../sim/vehicle";
import type { FurnitureExperiment } from "../sim/furniture";
import type { BenchKind } from "../core/types";
import { meltedFraction, type ContainerExperiment, type DropExperiment, type Experiment, type ProjectileExperiment, type Sample, type TestbedExperiment } from "../sim/experiments";
import {
  expansionCoefficient, hardnessPressure, impactEnergy, measuredConductivity, meterResistance, peak,
  resistivity, scaleReading, toVickers,
} from "../sim/results";
import type { SmartExperiment } from "../sim/smart";

// What a finished run measured, as named numbers. The notebook stores
// them, stations check them (PassCondition "answer" and "rank") and client
// jobs compare them (JobNeed). Pure: no DOM.

export interface MeasureDef {
  id: string;
  /** Plain label for the notebook and the editor. */
  label: string;
  unit: string;
}

/** The measures each bench kind records. */
export const MEASURES: Record<BenchKind, MeasureDef[]> = {
  tensile: [
    { id: "E", label: "Stiffness (E)", unit: "GPa" },
    { id: "yield", label: "Yield strength", unit: "MPa" },
    { id: "uts", label: "Tensile strength", unit: "MPa" },
    { id: "elongation", label: "Elongation at break", unit: "%" },
  ],
  press: [{ id: "compressive", label: "Compressive strength", unit: "MPa" }],
  impact: [{ id: "toughness", label: "Energy absorbed", unit: "J" }],
  hardness: [
    { id: "hardness", label: "Hardness", unit: "HV" },
    { id: "groove", label: "Groove width", unit: "mm" },
  ],
  scale: [
    { id: "density", label: "Density", unit: "kg/m3" },
    { id: "mass", label: "Mass", unit: "g" },
  ],
  furnace: [
    { id: "melted", label: "Melted", unit: "%" },
    { id: "core", label: "Core temperature", unit: "°C" },
  ],
  expansion: [{ id: "expansion", label: "Expansion", unit: "x10^-6 /K" }],
  hotplate: [{ id: "conductivity", label: "Thermal conductivity", unit: "W/(m K)" }],
  multimeter: [
    { id: "resistance", label: "Resistance", unit: "ohm" },
    { id: "resistivity", label: "Resistivity", unit: "ohm m" },
  ],
  testbed: [
    { id: "held", label: "Held (1) or sank (0)", unit: "" },
    { id: "settlement", label: "Settlement", unit: "mm" },
  ],
  projectile: [
    { id: "absorbed", label: "Energy absorbed", unit: "J" },
    { id: "dent", label: "Dent", unit: "mm" },
    { id: "through", label: "Went through (1) or held (0)", unit: "" },
    { id: "exitSpeed", label: "Exit speed", unit: "m/s" },
  ],
  drop: [
    { id: "held", label: "Held (1) or broke (0)", unit: "" },
    { id: "dent", label: "Dent", unit: "mm" },
  ],
  container: [
    { id: "leaked", label: "Leaked (1) or held (0)", unit: "" },
    { id: "eaten", label: "Wall eaten", unit: "g" },
    { id: "days", label: "Time", unit: "days" },
  ],
  mechanism: [
    { id: "ma", label: "Mechanical advantage", unit: "" },
    { id: "vr", label: "Velocity ratio", unit: "" },
    { id: "efficiency", label: "Efficiency", unit: "%" },
    { id: "lift", label: "Follower lift", unit: "mm" },
  ],
  bridge: [
    { id: "sag", label: "Deepest sag", unit: "mm" },
    { id: "mass", label: "Bridge mass", unit: "g" },
    { id: "carried", label: "Load carried across", unit: "kg" },
    { id: "breakLoad", label: "Load that broke it", unit: "kg" },
    { id: "loadPerGram", label: "Breaking load per gram of bridge", unit: "g" },
  ],
  helmet: [
    { id: "peak", label: "Peak on the head", unit: "g-force" },
    { id: "stopping", label: "Stopping distance", unit: "mm" },
    { id: "mass", label: "Helmet mass", unit: "g" },
  ],
  furniture: [
    { id: "moved", label: "Seat moved", unit: "mm" },
    { id: "mass", label: "Chair mass", unit: "kg" },
    { id: "breakLoad", label: "Load that broke it", unit: "kg" },
    { id: "loadPerKg", label: "Breaking load per kg of chair", unit: "kg" },
  ],
  vehicle: [
    { id: "peak", label: "Peak on the driver", unit: "g-force" },
    { id: "cabinLost", label: "Cabin length lost", unit: "%" },
    { id: "stopping", label: "Stopping distance", unit: "mm" },
    { id: "mass", label: "Body mass", unit: "kg" },
  ],
  bend: [
    { id: "stiffness", label: "Stiffness", unit: "N/mm" },
    { id: "maxLoad", label: "Highest load", unit: "N" },
    { id: "safetyFactor", label: "Safety factor", unit: "" },
  ],
  layup: [
    { id: "uts", label: "Tensile strength", unit: "MPa" },
    { id: "E", label: "Stiffness (E)", unit: "GPa" },
  ],
  smart: [
    { id: "voltage", label: "Highest voltage", unit: "V" },
    { id: "recovered", label: "Shape recovered", unit: "%" },
    { id: "light", label: "Least light through", unit: "%" },
    { id: "force", label: "Highest force", unit: "N" },
  ],
};

/** Slope through the origin of the elastic part, in the samples' units
 *  per unit strain; null if too few samples. The elastic part is the
 *  samples below 40% of the peak, up to the knee: where the secant falls
 *  under half its value at 10% of the peak (metals that yield early, such
 *  as stainless steel and lead, flow for a long way below 40%). */
export function elasticSlope(samples: readonly Sample[]): number | null {
  const p = peak(samples);
  const limit = 0.4 * p;
  const ref = samples.find((s) => s.strain > 0 && s.stress >= 0.1 * p);
  const knee = ref ? 0.9 * (ref.stress / ref.strain) : 0;
  let sxy = 0, sxx = 0, n = 0;
  for (const s of samples) {
    if (s.stress > limit) break;
    if (s.strain <= 0) continue;
    if (s.stress / s.strain < knee) break;
    sxy += s.strain * s.stress; sxx += s.strain * s.strain; n++;
  }
  return n >= 2 && sxx > 0 ? sxy / sxx : null;
}

/** 0.2% offset yield: the stress where the curve first falls below the
 *  elastic line moved over by 0.002 strain, up to the peak. MPa, or null
 *  (a brittle bar breaks before it yields). */
export function offsetYield(samples: readonly Sample[], slope = elasticSlope(samples)): number | null {
  if (!slope) return null;
  const p = peak(samples);
  for (const s of samples) {
    if (s.strain > 0.002 && s.stress <= slope * (s.strain - 0.002)) return s.stress;
    if (s.stress >= p) break;
  }
  return null;
}

/** Compressive strength from a press run, MPa: the peak where a brittle
 *  block crushed (its load fell below half its peak while the platen was
 *  still going down), else the 0.2% offset yield of a block that squashes,
 *  read on the way down. Null for one that did neither (rubber springs
 *  back). */
export function compressiveStrength(samples: readonly Sample[]): number | null {
  let best = 0, at = 0;
  const loading: Sample[] = [];
  for (const s of samples) {
    if (s.stress > best) { best = s.stress; at = s.strain; }
    else if (s.stress < 0.5 * best && s.strain >= at) return best;
    if (s.strain < (loading.at(-1)?.strain ?? 0)) break; // lifting off
    loading.push(s);
  }
  return offsetYield(loading);
}

/** Strain where the load first drops below a tenth of the peak after the
 *  peak; the last strain if it never does. */
export function breakStrain(samples: readonly Sample[]): number {
  const p = peak(samples);
  let seen = false;
  for (const s of samples) {
    if (s.stress >= p) seen = true;
    else if (seen && s.stress < 0.1 * p) return s.strain;
  }
  return samples.at(-1)?.strain ?? 0;
}

/** Everything a finished run measured. Measures a run cannot give (no
 *  yield in a brittle bar, no reading on an open circuit) are left out. */
export function measuresOf(exp: Experiment, samples: readonly Sample[]): Record<string, number> {
  const m: Record<string, number> = {};
  const put = (id: string, v: number | null | undefined) => {
    if (v !== null && v !== undefined && Number.isFinite(v)) m[id] = v;
  };
  const last = samples.at(-1);
  switch (exp.kind) {
    case "tensile":
    case "layup": {
      const slope = elasticSlope(samples);
      put("E", slope === null ? null : slope / 1000);
      put("uts", peak(samples));
      if (exp.kind === "tensile") {
        const y = offsetYield(samples, slope);
        put("yield", y);
        put("elongation", breakStrain(samples) * 100);
      }
      break;
    }
    case "press": put("compressive", compressiveStrength(samples)); break;
    case "impact": put("toughness", impactEnergy(samples)); break;
    case "helmet": {
      const s = (exp as HelmetExperiment).helmet;
      put("peak", s.peak);
      put("stopping", s.stopping);
      put("mass", s.mass);
      break;
    }
    case "furniture": {
      const s = (exp as FurnitureExperiment).furniture;
      put("moved", s.moved);
      put("mass", s.mass);
      if (s.rising && s.result === "collapsed") {
        put("breakLoad", s.load);
        put("loadPerKg", s.load / s.mass);
      }
      break;
    }
    case "vehicle": {
      const s = (exp as VehicleExperiment).vehicle;
      put("peak", s.peak);
      put("cabinLost", s.intrusion * 100);
      put("stopping", s.stopping);
      put("mass", s.shellMass);
      break;
    }
    case "bridge": {
      const b = (exp as BridgeExperiment).bridge;
      put("sag", b.sink);
      put("mass", b.mass);
      if (!b.rising) put("carried", b.result === "crossed" ? b.load : 0);
      else if (b.result === "collapsed") {
        put("breakLoad", b.load);
        put("loadPerGram", (b.load * 1000) / b.mass);
      }
      break;
    }
    case "mechanism": {
      const s = (exp as MechanismExperiment).mech;
      if (s.setup.type === "cam") put("lift", Math.max(0, ...samples.map((x) => x.stress)));
      else {
        put("ma", s.ratios.ma);
        put("vr", s.ratios.vr);
        put("efficiency", s.ratios.efficiency * 100);
      }
      break;
    }
    case "bend": {
      put("stiffness", elasticSlope(samples));
      put("maxLoad", peak(samples));
      put("safetyFactor", peak(samples) / (exp as BendExperiment).bend.workingLoad);
      break;
    }
    case "hardness":
      // The scratch test (scratch.ts) measures a groove, not a pressure.
      if ("scratch" in exp) put("groove", peak(samples));
      else put("hardness", toVickers(hardnessPressure(samples)));
      break;
    case "scale": {
      const r = scaleReading(exp, samples);
      put("density", r?.density);
      put("mass", r ? r.mass * 1000 : null);
      break;
    }
    case "furnace":
      put("melted", meltedFraction(exp.lattice) * 100);
      put("core", last?.stress);
      break;
    case "expansion": put("expansion", expansionCoefficient(exp, samples)); break;
    case "hotplate": put("conductivity", measuredConductivity(exp)); break;
    case "multimeter": {
      const R = meterResistance(samples);
      put("resistance", R);
      put("resistivity", R === null ? null : resistivity(exp, R));
      break;
    }
    case "testbed": {
      const t = (exp as TestbedExperiment).testbed;
      put("held", t.result === "held" ? 1 : 0);
      put("settlement", last?.stress);
      break;
    }
    case "drop": {
      const d = (exp as DropExperiment).drop;
      put("held", d.result === "held" ? 1 : 0);
      if (d.result === "held") put("dent", last?.strain);
      break;
    }
    case "projectile": {
      const p = (exp as ProjectileExperiment).projectile;
      put("absorbed", p.energy - p.energyLeft);
      put("through", p.result === "through" ? 1 : 0);
      if (p.result === "held") put("dent", p.dent);
      if (p.result === "through") put("exitSpeed", p.exitSpeed);
      break;
    }
    case "container": {
      const c = (exp as ContainerExperiment).container;
      put("leaked", c.holes.length > 0 || c.level <= 0 ? 1 : 0);
      put("eaten", c.lost * 1000);
      put("days", c.time / 86400);
      break;
    }
    case "smart": {
      const s = (exp as SmartExperiment).smart;
      const ys = samples.map((x) => x.stress);
      if (s.behaviour === "piezo" || s.behaviour === "thermoelectric") put("voltage", Math.max(0, ...ys));
      if (s.behaviour === "shapeMemory") put("recovered", (s.recovered ?? 0) * 100);
      if (s.behaviour === "photochromic") put("light", Math.min(...ys));
      if (s.behaviour === "mrFluid" || s.behaviour === "erFluid") put("force", Math.max(0, ...ys));
      break;
    }
  }
  return m;
}
