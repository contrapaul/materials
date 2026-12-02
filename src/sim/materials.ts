import data from "../../data/materials.json";
import tuning from "../../data/tuning.json";

// The material table, and how each material becomes bond rules for the
// lattice. Edit data/materials.json, not this file.

export interface Material {
  id: number;
  name: string;
  color: string;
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
}

export const MATERIALS: Material[] = data.materials;

const byId = new Map(MATERIALS.map((m) => [m.id, m]));
const byName = new Map(MATERIALS.map((m) => [m.name, m]));

export function materialById(id: number): Material {
  const m = byId.get(id);
  if (!m) throw new Error(`unknown material id ${id}`);
  return m;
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
  };
}
