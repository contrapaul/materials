import data from "../../data/materials.json";
import tuning from "../../data/tuning.json";

// The material table, and how each material becomes bond rules for the
// lattice. Edit data/materials.json, not this file.

export const FAMILIES = ["metal", "timber", "plastic", "glass and ceramic", "composite", "smart", "natural"] as const;
export type Family = (typeof FAMILIES)[number];

/** How a material looks in the light: roughness (0 mirror to 1 matt),
 *  metalness (0 to 1) and opacity (1 solid). Drawing only. */
export type Finish = [roughness: number, metalness: number, opacity: number];

export interface Material {
  id: number;
  name: string;
  color: string;
  finish: Finish;
  /** kg/m3 */
  density: number;
  /** Young's modulus, GPa */
  E: number;
  /** MPa */
  yield: number;
  /** MPa */
  uts: number;
  /** Plastic strain before failure, as a fraction */
  elongation: number;
  /** MPa */
  compressive: number;
  compressiveBrittle: boolean;
  /** W/(m K) */
  thermalConductivity: number;
  /** J/(kg K) */
  specificHeat: number;
  /** Linear expansion, millionths per K. */
  expansion: number;
  /** C, or null when it chars, burns or decomposes before it melts. */
  melt: number | null;
  /** ohm metres */
  resistivity: number;
  /** Selection data (P8): not simulated, shown in the data panel and
   *  checked by client jobs. See SELECTION in src/training/selection.ts. */
  family: Family;
  /** US dollars per kg, bulk, rough. */
  cost: number;
  /** Embodied kg CO2e per kg, rough. */
  co2: number;
  recyclable: "yes" | "some" | "no";
  biodegradable: "yes" | "no";
  foodContact: "yes" | "some grades" | "no";
  toxicity: "low" | "some" | "high";
  /** Vickers hardness, HV, typical handbook value (bench materials only).
   *  The hardness bench reads it (curves.ts) and the scratch test uses it. */
  hardness?: number;
  /** Charpy energy, J, for a 10 mm square notched bar at room temperature
   *  (bench materials only). The impact bench reads it (curves.ts). */
  impact?: number;
  /** Set for materials used on one bench only (P6): "layup" for the
   *  epoxy and fibres, "smart" for the smart bench's specimens,
   *  "helmet" for the helmet scene's liner foam, "testbed" for the test
   *  bed's soft clay. */
  only?: "layup" | "smart" | "helmet" | "testbed";
}

/** Bond rules for one material, all as strains except kSI and density. */
export interface BondRules {
  /** Spring stiffness of one bond in N/m, before the voxel size is applied: k = kSI * h. */
  kPerMetre: number;
  /** Elastic strain at which tension yielding starts. */
  y0: number;
  /** Extra elastic strain allowed per unit of plastic strain (work hardening). */
  hard: number;
  /** Total bond strain that snaps the bond in tension. */
  breakT: number;
  /** Elastic strain at which compression yielding starts. */
  yC: number;
  /** Total compressive bond strain that crushes the bond. */
  breakC: number;
  density: number;
  /** Brittle materials: how fast a bond weakens once its nodes are cracked, so a crack runs. */
  soften: number;
  /** Linear expansion per K. */
  expansion: number;
  /** C; NO_MELT when it does not melt. Bonds weaken toward it and break at it. */
  melt: number;
  /** W/(m K) */
  conductivity: number;
  /** Heat to warm one cubic metre by 1 K, J/(m3 K): density times specific heat. */
  heatCapacity: number;
}

/** Melting point given to materials that do not melt, C. */
export const NO_MELT = 1e9;

export const MATERIALS: Material[] = data.materials as unknown as Material[];

/** The materials every general bench offers and calibrates: all but the
 *  ones kept for one bench. */
export const BENCH_MATERIALS: Material[] = MATERIALS.filter((m) => !m.only);

const byId = new Map(MATERIALS.map((m) => [m.id, m]));
const byName = new Map(MATERIALS.map((m) => [m.name, m]));

export function materialById(id: number): Material {
  const m = byId.get(id);
  if (!m) throw new Error(`unknown material id ${id}`);
  return m;
}

/** Ids kept for sheet materials (vehicle scene): a made-up entry that only
 *  the rig's own lattice uses, replaced each time the rig is built. */
export const SHEET_IDS = [60, 61, 62] as const;

export function setSheetMaterial(id: (typeof SHEET_IDS)[number], m: Material) {
  byId.set(id, { ...m, id });
}

export function materialByName(name: string): Material {
  const m = byName.get(name);
  if (!m) throw new Error(`unknown material ${name}`);
  return m;
}

/** Turn table values into bond rules. Ductile materials stretch to their
 *  elongation; brittle ones (elongation 0) snap at their tensile strength. */
export function bondRules(m: Material): BondRules {
  const E = m.E * 1e3; // MPa
  // A spring lattice yields about 1.75 times above its bonds' yield strain,
  // because the diagonal bonds stay elastic; yieldFactor corrects for that.
  const brittle = m.elongation === 0;
  const y0 = (m.yield / E) * (brittle ? 1 : tuning.yieldFactor);
  const utsStrain = (m.uts / E) * (brittle ? 1 : tuning.yieldFactor);
  const hard = m.elongation > 0
    ? Math.min(tuning.maxHardening, Math.max(0, (utsStrain - y0) / m.elongation))
    : 0;
  const breakT = Math.max(utsStrain, y0) + m.elongation * tuning.neckFactor;
  // Brittle crush: inside a squashed block the bonds along the load strain
  // more than the block does, so crushFactor (set from glass) lifts it.
  const yC = (m.compressive / E) * (m.compressiveBrittle ? tuning.crushFactor : tuning.compressFactor);
  const breakC = m.compressiveBrittle ? yC : 0.9;
  return {
    kPerMetre: tuning.kFactor * m.E * 1e9,
    y0,
    hard,
    breakT,
    yC,
    breakC,
    density: m.density,
    soften: brittle ? tuning.brittleSoftening : 0,
    expansion: m.expansion * 1e-6,
    melt: m.melt ?? NO_MELT,
    conductivity: m.thermalConductivity,
    heatCapacity: m.density * m.specificHeat,
  };
}
