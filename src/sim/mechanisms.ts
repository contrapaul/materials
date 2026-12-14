import data from "../../data/mechanisms.json";
import { KGF } from "./curves";
import type { Experiment, Sample } from "./experiments";
import { boxGrid, buildLattice, STATE_STRIDE } from "./lattice";
import { materialByName } from "./materials";
import { defaultParams } from "./params";

// The mechanisms bench (HL mechanical systems, A3.3 and B3.3). Like the
// smart rigs these are rules, not lattice mechanics: next() moves the
// machine by one frame and lifts the crate (voxels moved by the rule, no
// solver); the rig view draws the machine from the state. Numbers in
// data/mechanisms.json. Pure: no DOM.

export type CamProfile = "eccentric" | "pear" | "heart" | "snail";

export interface MechanismSetup {
  id: string;
  label: string;
  type: "lever" | "pulley" | "gears" | "belt" | "cam";
  /** mm the load rises (a cam: the follower's highest rise). */
  lift: number;
  class?: 1 | 2 | 3;
  effortArm?: number;
  loadArm?: number;
  ropes?: number;
  teeth?: [number, number][];
  idler?: number;
  pulleys?: [number, number];
  crank?: number;
  drum?: number;
  profile?: CamProfile;
  turns?: number;
}

export const MECHANISMS = data.setups as MechanismSetup[];
export const RIG = data.rig;

export interface Ratios {
  /** Effort distance over load distance. */
  vr: number;
  /** Load over effort. */
  ma: number;
  /** Work out over work in, 0 to 1. */
  efficiency: number;
  /** Does the drum turn the same way as the crank? (Winches only.) */
  sameDirection: boolean;
}

/** VR, MA and efficiency of a setup, from its sizes and data efficiencies. */
export function ratios(s: MechanismSetup): Ratios {
  const e = data.efficiency;
  let vr = 1, efficiency = 1, sameDirection = true;
  if (s.type === "lever") {
    vr = s.effortArm! / s.loadArm!;
    efficiency = e.pivot;
  } else if (s.type === "pulley") {
    vr = s.ropes!;
    efficiency = e.sheave ** s.ropes!;
  } else if (s.type === "gears") {
    let meshes = 0;
    vr = s.crank! / s.drum!;
    for (const [driver, driven] of s.teeth!) { vr *= driven / driver; meshes += 1; }
    if (s.idler) meshes += 1;
    efficiency = e.mesh ** meshes;
    sameDirection = meshes % 2 === 0;
  } else if (s.type === "belt") {
    vr = (s.crank! / s.drum!) * (s.pulleys![1] / s.pulleys![0]);
    efficiency = e.belt;
  }
  return { vr, ma: vr * efficiency, efficiency, sameDirection };
}

/** Follower rise as a share of the cam's lift, 0 to 1, at cam angle a (radians). */
export function camLift(profile: CamProfile, a: number): number {
  const turn = 2 * Math.PI;
  const t = ((a % turn) + turn) % turn; // 0 to 2 pi
  switch (profile) {
    case "eccentric": return (1 - Math.cos(t)) / 2;
    case "pear": return t < Math.PI ? 0 : (1 - Math.cos(2 * (t - Math.PI))) / 2;
    case "heart": return t <= Math.PI ? t / Math.PI : 2 - t / Math.PI;
    case "snail": return t / turn;
  }
}

/** What the rig view and the readouts need. Angles in radians. */
export interface MechanismState {
  setup: MechanismSetup;
  ratios: Ratios;
  /** N */
  load: number;
  effort: number;
  /** mm moved so far by the effort and by the load (a cam: the follower's rise now). */
  effortMoved: number;
  loadRaised: number;
  /** Lever: beam turn. Winches: crank turn. Cam: cam turn. */
  angle: number;
  /** Winches: drum turn (signed: negative is the other way from the crank). */
  drumAngle: number;
  /** Crate offset at rest, rig units: the crate's lowest voxel row. */
  restY: number;
  /** Crate offset now, rig units. */
  crate: [number, number, number];
  progress: number;
  status: "ready" | "lifting" | "turning" | "done";
}

export type MechanismExperiment = Experiment & { mech: MechanismState };

export interface MechanismOptions {
  /** Index into MECHANISMS. */
  setup: number;
  /** kg */
  load: number;
}

export const MECHANISM_UNITS = { lift: { x: "mm", y: "mm" }, cam: { x: "degrees", y: "mm" } };

export function mechanismTest(o: MechanismOptions): MechanismExperiment {
  const s = MECHANISMS[o.setup] ?? MECHANISMS[0]!;
  const r = ratios(s);
  const n = data.crate, u = data.unit;
  const lattice = buildLattice(boxGrid(n, n, n, materialByName(data.crateMaterial).id), u / 1000);
  const load = o.load * KGF;
  const mech: MechanismState = {
    setup: s, ratios: r, load,
    effort: s.type === "cam" ? 0 : load / r.ma,
    effortMoved: 0, loadRaised: 0, angle: 0, drumAngle: 0,
    restY: 0, crate: [0, 0, 0], progress: 0, status: "ready",
  };
  const place = () => {
    const [x, y, z] = crateAt(s, mech);
    mech.crate = [x, y, z];
    for (let i = 0; i < lattice.n; i++) {
      const b = i * STATE_STRIDE, c = i * 3;
      lattice.state[b] = lattice.cell[c] + x;
      lattice.state[b + 1] = lattice.cell[c + 1] + y;
      lattice.state[b + 2] = lattice.cell[c + 2] + z;
    }
  };
  place();
  mech.restY = mech.crate[1];

  const params = defaultParams();
  params.gravity = [0, 0, 0];
  let frame = 0;
  const exp: MechanismExperiment = {
    kind: "mechanism",
    lattice,
    solverless: true,
    units: s.type === "cam" ? MECHANISM_UNITS.cam : MECHANISM_UNITS.lift,
    specimen: { area: (n * u / 1000) ** 2, volume: lattice.n * (u / 1000) ** 3 },
    done: false,
    mech,
    next() {
      if (exp.done) return params;
      frame++;
      const p = (mech.progress = Math.min(1, frame / data.frames));
      if (s.type === "cam") {
        mech.angle = 2 * Math.PI * (s.turns ?? 1) * p;
        mech.loadRaised = s.lift * camLift(s.profile!, mech.angle);
        mech.effortMoved = (mech.angle * 180) / Math.PI;
        mech.status = "turning";
      } else {
        mech.loadRaised = s.lift * p;
        mech.effortMoved = mech.loadRaised * r.vr;
        turnParts(s, mech);
        mech.status = "lifting";
      }
      place();
      if (p >= 1) { exp.done = true; mech.status = "done"; }
      return params;
    },
    read(): Sample {
      // Cams: cam angle (degrees) against follower rise (mm). The rest:
      // effort moved against load raised, both mm (the slope is 1 / VR).
      return { strain: mech.effortMoved, stress: mech.loadRaised };
    },
  };
  return exp;
}

/** Lever beam turn, or crank and drum turns, for the lift so far. */
function turnParts(s: MechanismSetup, m: MechanismState) {
  if (s.type === "lever") {
    m.angle = Math.asin(Math.min(1, m.loadRaised / s.loadArm!));
  } else if (s.type === "gears" || s.type === "belt") {
    m.drumAngle = (m.loadRaised / s.drum!) * (m.ratios.sameDirection ? 1 : -1);
    m.angle = m.effortMoved / s.crank!;
  }
}

/** Where the crate's corner voxel sits, rig units. The rig view draws the
 *  machine to meet it. Levers: the crate rides the beam at the load arm.
 *  Pulleys and winches: it hangs, lowest row at y 0 when at rest. Cams: it
 *  sits on the follower rod. x 0 is the pivot, pulley or shaft. */
export function crateAt(s: MechanismSetup, m: MechanismState): [number, number, number] {
  const u = data.unit, half = data.crate / 2 - 0.5, z = -half;
  if (s.type === "lever") {
    const side = s.class === 1 ? -1 : 1;
    const rot = side * m.angle; // class 1 turns the other way
    const x = side * (s.loadArm! / u), t = RIG.beam / 2;
    const px = x * Math.cos(rot) - t * Math.sin(rot);
    const py = x * Math.sin(rot) + t * Math.cos(rot) + RIG.pivotHeight;
    return [px - half, py + 0.5, z];
  }
  if (s.type === "cam") {
    return [-half, RIG.shaft + RIG.camBase + (s.lift / u) * camLift(s.profile!, m.angle) + RIG.rod + 0.5, z];
  }
  // Hangs from the rope: under the pulley for pulleys, under the jib pulley for winches.
  const x = s.type === "pulley" ? 0 : RIG.jib + s.drum! / u;
  return [x - half, m.loadRaised / u + 0.5, z];
}
