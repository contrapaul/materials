import beams from "../../data/beams.json";
import shape from "../../data/curves.json";
import tuning from "../../data/tuning.json";
import { cutPlane } from "./cut";
import { curveReader, smoothRamp, type Experiment } from "./experiments";
import { buildLattice } from "./lattice";
import { materialById, type Material } from "./materials";
import { defaultParams } from "./params";

// The bending bench (HL structures, A3.2 and B3.2): a beam on two supports,
// pushed down at mid-span. Like the other mechanical benches (curves.ts),
// the readings come from theory on the table's values: stiffness 48 E I /
// L^3, first yield where M c / I reaches the yield strength, plastic
// collapse at M = yield times the plastic modulus, and a brittle beam snaps
// where M c / I reaches its tensile strength. The lattice shows the beam
// bending and is cut at mid-span where a brittle one snaps. Pure: no DOM.

export interface BeamSection {
  id: string;
  label: string;
  /** Rows from top to bottom, # for material, across the beam's width. */
  rows: string[];
}

export const BEAM_SECTIONS: BeamSection[] = beams.sections;

export interface SectionProperties {
  /** m2 */
  area: number;
  /** Second moment of area about the horizontal axis through the centroid, m4. */
  I: number;
  /** Distance from that axis to the furthest fibre, m. */
  c: number;
  /** Plastic modulus, m3: the moment a fully yielded section carries, per MPa of yield. */
  Zp: number;
  /** Overall width and depth, m. */
  width: number;
  depth: number;
}

/** Section properties of a voxel cross-section, each voxel h by h. */
export function sectionProperties(s: BeamSection, h: number): SectionProperties {
  const n = s.rows.length;
  const ys: number[] = []; // bottom edge of each voxel, voxels from the bottom
  s.rows.forEach((row, r) => { for (const ch of row) if (ch === "#") ys.push(n - 1 - r); });
  const A = h * h;
  const centroid = ys.reduce((a, y) => a + y + 0.5, 0) / ys.length;
  let I = 0, c = 0;
  for (const y of ys) {
    I += A * (1 / 12 + (y + 0.5 - centroid) ** 2) * h * h;
    c = Math.max(c, Math.abs(y - centroid), Math.abs(y + 1 - centroid));
  }
  // Plastic neutral axis: as much area above it as below.
  const perRow = new Map<number, number>();
  for (const y of ys) perRow.set(y, (perRow.get(y) ?? 0) + 1);
  const half = ys.length / 2;
  let below = 0, pna = 0;
  for (const y of [...perRow.keys()].sort((a, b) => a - b)) {
    const count = perRow.get(y)!;
    if (below + count >= half) { pna = y + (half - below) / count; break; }
    below += count;
  }
  // Integral of |y - pna| over each voxel's height: F(t) = t |t| / 2.
  const F = (t: number) => (t * Math.abs(t)) / 2;
  let Zp = 0;
  for (const y of ys) Zp += (F(y + 1 - pna) - F(y - pna)) * h * h * h;
  return {
    area: ys.length * A,
    I,
    c: c * h,
    Zp,
    width: Math.max(...s.rows.map((r) => r.length)) * h,
    depth: n * h,
  };
}

export interface BendCurve {
  /** Load at mid-span, N, at a deflection in metres. 0 once snapped. */
  load(deflection: number): number;
  /** Deflection where the run ends (the snap, or the furthest push), m. */
  end: number;
  /** Load at the first yield, N (a brittle beam: at the snap). */
  yieldLoad: number;
  /** Load at the snap, N; null for a beam that does not snap in the test. */
  breakLoad: number | null;
  /** N/m */
  stiffness: number;
  knots: number[];
}

/** Load against mid-span deflection for a beam of span L, m. */
export function bendCurve(m: Material, p: SectionProperties, L: number): BendCurve {
  const k = (48 * m.E * 1e9 * p.I) / L ** 3;
  const furthest = beams.ductileDeflection * L;
  if (m.elongation === 0) {
    const Fb = (4 * m.uts * 1e6 * p.I) / (p.c * L);
    const db = Fb / k;
    // Too bendy to snap within the test (rubber): it just bends.
    if (db > furthest) return { load: (d) => k * Math.max(0, Math.min(d, furthest)), end: furthest, yieldLoad: Fb, breakLoad: null, stiffness: k, knots: [furthest] };
    return { load: (d) => (d <= db ? k * Math.max(0, d) : 0), end: db, yieldLoad: Fb, breakLoad: Fb, stiffness: k, knots: [db] };
  }
  const Fy = (4 * m.yield * 1e6 * p.I) / (p.c * L);
  const Fp = (4 * m.yield * 1e6 * p.Zp) / L;
  const dy = Fy / k;
  const end = Math.max(furthest, dy);
  // Past the first yield the load climbs toward the collapse load. The
  // shape is the solid rectangle's moment against curvature, used here as
  // load against deflection: close enough to read, not exact.
  const load = (d: number) => (d <= dy ? k * Math.max(0, d) : Fp - (Fp - Fy) * (dy / Math.min(d, end)) ** 2);
  return { load, end, yieldLoad: Fy, breakLoad: null, stiffness: k, knots: [dy, end] };
}

export interface BendOptions {
  materialId: number;
  /** Index into BEAM_SECTIONS. */
  section: number;
  /** N: the load the beam is meant to carry, for the safety factor. */
  workingLoad: number;
}

export interface BendExperiment extends Experiment {
  bend: { section: BeamSection; I: number; workingLoad: number };
}

/** A beam along x on two supports near its ends (group 1, bottom row),
 *  pushed down at mid-span (group 2, top row). */
export function bendTest(o: BendOptions): BendExperiment {
  const h = beams.h;
  const section = BEAM_SECTIONS[o.section] ?? BEAM_SECTIONS[0]!;
  const props = sectionProperties(section, h);
  const m = materialById(o.materialId);
  const L = beams.span * h;
  const curve = bendCurve(m, props, L);

  const nx = beams.span + 2 * beams.overhang + 1, ny = section.rows.length;
  const nz = Math.max(...section.rows.map((r) => r.length));
  const cells = new Uint8Array(nx * ny * nz);
  section.rows.forEach((row, r) => {
    const y = ny - 1 - r;
    for (let z = 0; z < row.length; z++) if (row[z] === "#") for (let x = 0; x < nx; x++) cells[x + nx * (y + ny * z)] = o.materialId;
  });
  const s0 = beams.overhang, s1 = nx - 1 - beams.overhang, mid = (s0 + s1) / 2;
  const lattice = buildLattice({ nx, ny, nz, cells }, h, (x, y) =>
    y === 0 && (x === s0 || x === s1) ? 1 : y === ny - 1 && x === mid ? 2 : 0,
    shape.breakScale,
  );

  const params = defaultParams();
  const speed = curve.end / h / beams.seconds; // voxels per s
  const read = curveReader(curve.knots);
  let step = 0, travel = 0, beyond = 0, broken = false;
  const exp: BendExperiment = {
    kind: "bend",
    lattice,
    bend: { section, I: props.I, workingLoad: o.workingLoad },
    release: "split",
    // The halves drop off the supports, outward from mid-span.
    throw(isl) {
      return [Math.sign(isl.centre[0] - mid) * tuning.impactThrow * 0.5, -tuning.impactThrow * 0.5, 0];
    },
    maxBatch: 25,
    specimen: { area: props.area, volume: lattice.n * h ** 3 },
    fineStrain: curve.breakLoad === null && m.elongation > 0 ? 2 * (curve.yieldLoad / curve.stiffness) * 1000 : 0,
    cuts: [],
    done: false,
    next() {
      const v = broken ? shape.afterBreakSpeed : speed * smoothRamp(++step, tuning.rampSteps);
      params.group2Vel = [0, -v, 0];
      travel += v * params.dt;
      if (broken) { if ((beyond += v * params.dt) >= shape.afterBreakVoxels) exp.done = true; }
      else if (curve.breakLoad === null && travel * h >= curve.end) exp.done = true;
      return params;
    },
    read() {
      // The graph ends at the snap.
      if (broken) return { strain: curve.end * 1000, stress: 0 };
      const d = read(Math.min(travel * h, curve.end));
      const load = curve.load(d);
      if (curve.breakLoad !== null && d >= curve.end) {
        broken = true;
        exp.cuts!.push(...cutPlane(lattice, 0, mid));
      }
      return { strain: d * 1000, stress: load };
    },
  };
  return exp;
}
