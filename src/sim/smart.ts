import data from "../../data/smart.json";
import tuning from "../../data/tuning.json";
import { boxGrid, buildLattice, STATE_STRIDE, type Lattice, type VoxelGrid } from "./lattice";
import { defaultParams } from "./params";
import { materialByName } from "./materials";
import type { Experiment } from "./experiments";

// The smart materials bench (P6). Like the container, these rigs are
// rules, not lattice mechanics: next() moves each one by a frame's worth
// of time, writes the specimen's shape and temperature into the lattice
// for drawing, and the bench makes no solver. Numbers in data/smart.json.

export const BEHAVIOURS = ["piezo", "shapeMemory", "photochromic", "mrFluid", "erFluid", "thermoelectric"] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];

/** The rule numbers per behaviour, as in data/smart.json. */
export const SMART = data as unknown as {
  fluids: { name: string; colour: string }[];
} & Record<Behaviour, { materials: string[]; choices: { label: string }[]; default: number; frameTime: number }>;

/** Graph axes per behaviour (they override SAMPLE_UNITS.smart). */
export const SMART_UNITS: Record<Behaviour, { x: string; y: string }> = {
  piezo: { x: "s", y: "V" },
  shapeMemory: { x: "°C", y: "%" },
  photochromic: { x: "s", y: "%" },
  mrFluid: { x: "mm", y: "N" },
  erFluid: { x: "mm", y: "N" },
  thermoelectric: { x: "K", y: "V" },
};

/** What a smart rig reports besides its samples. Fields not used by a
 *  behaviour stay undefined. */
export interface SmartState {
  behaviour: Behaviour;
  /** The specimen's material, or the fluid for mrFluid and erFluid. */
  material: string;
  /** The choice's label ("100 N", "0.5 T", "UV lamp"). */
  choice: string;
  /** piezo: squeezing, holding, releasing, resting. shapeMemory: bending,
   *  released, heating. photochromic: lamp on, lamp off. Fluids: pushing.
   *  thermoelectric: warming. All end at done. */
  status: string;
  /** Simulated time, s. */
  time: number;
  /** piezo: the squeeze; fluids: the force on the blade. N. */
  force?: number;
  /** piezo: stress in the disc, kPa. Fluids: the fluid's yield stress, kPa. */
  stress?: number;
  /** piezo and thermoelectric, V. */
  voltage?: number;
  /** piezo: the highest voltage so far, V. */
  peak?: number;
  /** shapeMemory: water and wire temperature. thermoelectric: plate and
   *  hot side. C. */
  bath?: number;
  temperature?: number;
  /** shapeMemory: the bend now, degrees. */
  angle?: number;
  /** shapeMemory: how much of the bend has gone, 0 to 1. */
  recovered?: number;
  /** photochromic: 0 clear to 1 fully dark; light through, percent. */
  darkness?: number;
  light?: number;
  lamp?: boolean;
  /** Fluids: how deep the blade is, mm. */
  depth?: number;
  /** thermoelectric: hot side minus cold side, K. */
  deltaT?: number;
}

export type SmartExperiment = Experiment & { smart: SmartState };

export interface SmartOptions {
  behaviour: Behaviour;
  /** One of the behaviour's materials; the first (the smart one) by default. */
  material?: string;
  /** Index into the behaviour's choices; its default when unset. */
  choice?: number;
}

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** A rig's moving parts: advance by dt seconds, then report a sample. */
interface Rule {
  lattice: Lattice;
  specimen: { area: number; volume: number };
  step(dt: number): void;
  sample(): { strain: number; stress: number };
}

export function smartTest(o: SmartOptions): Experiment {
  const d = SMART[o.behaviour];
  const material = o.material ?? d.materials[0]!;
  if (!d.materials.includes(material)) throw new Error(`${material} is not on the ${o.behaviour} rig`);
  const smart = material === d.materials[0];
  const ci = o.choice ?? d.default;
  const choice = d.choices[ci];
  if (!choice) throw new Error(`no choice ${ci} on the ${o.behaviour} rig`);
  const state: SmartState = { behaviour: o.behaviour, material, choice: choice.label, status: "", time: 0 };
  const rule = RULES[o.behaviour](state, smart, choice as never);
  const params = defaultParams();
  params.gravity = [0, 0, 0];
  const exp: Experiment = {
    kind: "smart",
    lattice: rule.lattice,
    solverless: true,
    units: SMART_UNITS[o.behaviour],
    specimen: rule.specimen,
    done: false,
    next() {
      if (!exp.done) {
        rule.step(d.frameTime);
        state.time += d.frameTime;
        exp.done = state.status === "done";
      }
      return params;
    },
    read() {
      return rule.sample();
    },
  };
  (exp as SmartExperiment).smart = state;
  return exp;
}

function lattice(grid: VoxelGrid, h: number) {
  const L = buildLattice(grid, h);
  return { L, specimen: { area: grid.nx * grid.nz * h * h, volume: L.n * h ** 3 } };
}

/** Move node i to cell + (dx, dy, dz) voxels. */
function place(L: Lattice, i: number, x: number, y: number, z: number) {
  const b = i * STATE_STRIDE;
  L.state[b] = x; L.state[b + 1] = y; L.state[b + 2] = z;
}

const RULES: Record<Behaviour, (s: SmartState, smart: boolean, choice: never) => Rule> = {
  /** A disc squeezed and let go. Voltage = g33 x stress x thickness. */
  piezo(s, smart, choice: { force: number }) {
    const d = data.piezo;
    const [nx, ny, nz] = d.size as [number, number, number];
    const id = materialByName(s.material).id;
    const { L, specimen } = lattice(boxGrid(nx, ny, nz, id), d.h);
    const E = materialByName(s.material).E * 1e9;
    const g = smart ? d.g33 : 0;
    const t1 = d.squeeze, t2 = t1 + d.hold, t3 = t2 + d.release, t4 = t3 + d.rest;
    s.peak = 0;
    return {
      lattice: L, specimen,
      step() {
        const t = s.time;
        const f = t < t1 ? smoothstep(t / t1) : t < t2 ? 1 : t < t3 ? 1 - smoothstep((t - t2) / d.release) : 0;
        s.status = t < t1 ? "squeezing" : t < t2 ? "holding" : t < t3 ? "releasing" : t < t4 ? "resting" : "done";
        s.force = choice.force * f;
        const stress = s.force / specimen.area;
        s.stress = stress / 1000;
        s.voltage = g * stress * ny * d.h;
        s.peak = Math.max(s.peak!, s.voltage);
        for (let i = 0; i < L.n; i++) {
          const c = i * 3;
          place(L, i, L.cell[c]!, L.cell[c + 1]! * (1 - stress / E), L.cell[c + 2]!);
        }
      },
      sample: () => ({ strain: s.time, stress: s.voltage! }),
    };
  },

  /** A straight wire bent into a U, let go, then warmed in water. */
  shapeMemory(s, smart, choice: { bath: number }) {
    const d = data.shapeMemory;
    const n = d.length;
    const { L, specimen } = lattice(boxGrid(n, 1, 1, materialByName(s.material).id), d.h);
    const springback = d.springback[s.material as keyof typeof d.springback];
    const t1 = d.bendTime, t2 = t1 + d.releaseTime;
    const room = tuning.roomTemp;
    let heated = 0;
    s.bath = room; s.temperature = room; s.recovered = 0; s.angle = 0;
    const shape = (deg: number) => {
      const th = (deg * Math.PI) / 180, mid = (n - 1) / 2;
      for (let i = 0; i < L.n; i++) {
        const u = L.cell[i * 3]! - mid;
        if (th < 1e-6) { place(L, i, mid + u, 0, 0); continue; }
        const R = (n - 1) / th;
        place(L, i, mid + R * Math.sin(u / R), R * (1 - Math.cos(u / R)), 0);
      }
    };
    return {
      lattice: L, specimen,
      step(dt) {
        const t = s.time;
        if (t < t1) {
          s.status = "bending";
          s.angle = d.bend * smoothstep(t / t1);
        } else if (t < t2) {
          s.status = "released";
          s.angle = d.bend * (1 - springback * smoothstep((t - t1) / d.releaseTime));
        } else {
          s.status = "heating";
          s.bath = Math.min(choice.bath, s.bath! + d.heatRate * dt);
          s.temperature! += ((s.bath! - s.temperature!) * dt) / d.wireLag;
          if (smart) s.recovered = Math.max(s.recovered!, smoothstep((s.temperature! - d.As) / (d.Af - d.As)));
          s.angle = d.bend * (1 - springback) * (1 - s.recovered!);
          if (s.bath! >= choice.bath && (heated += dt) >= d.holdTime) s.status = "done";
        }
        shape(s.angle);
        for (let i = 0; i < L.n; i++) L.state[i * STATE_STRIDE + 9] = s.temperature!;
      },
      sample: () => ({ strain: s.temperature!, stress: s.recovered! * 100 }),
    };
  },

  /** A lens under a lamp that is switched off part way. */
  photochromic(s, smart, choice: { uv: number }) {
    const d = data.photochromic;
    const [nx, ny, nz] = d.size as [number, number, number];
    const { L, specimen } = lattice(boxGrid(nx, ny, nz, materialByName(s.material).id), d.h);
    s.darkness = 0; s.light = d.clear;
    return {
      lattice: L, specimen,
      step(dt) {
        s.lamp = s.time < d.lampTime;
        s.status = s.time >= d.duration ? "done" : s.lamp ? "lamp on" : "lamp off";
        if (smart) {
          const uv = s.lamp ? choice.uv : 0;
          s.darkness! += dt * ((uv * (1 - s.darkness!)) / d.darkenTime - s.darkness! / d.fadeTime);
        }
        s.light = d.clear - (d.clear - d.dark) * s.darkness!;
      },
      sample: () => ({ strain: s.time, stress: s.light! }),
    };
  },

  mrFluid: (s, smart, choice: { yieldStress: number }) => fluid(data.mrFluid, s, smart, choice),
  erFluid: (s, smart, choice: { yieldStress: number }) => fluid(data.erFluid, s, smart, choice),

  /** A module of legs between a hot plate and a cold block at room
   *  temperature. Voltage = couples x seebeck x temperature difference. */
  thermoelectric(s, smart, choice: { plate: number }) {
    const d = data.thermoelectric;
    const n = 2 * d.legs - 1;
    const cells = new Uint8Array(n * d.legHeight * n);
    const id = materialByName(s.material).id;
    for (let z = 0; z < n; z += 2) for (let y = 0; y < d.legHeight; y++) for (let x = 0; x < n; x += 2) cells[x + n * (y + d.legHeight * z)] = id;
    const { L, specimen } = lattice({ nx: n, ny: d.legHeight, nz: n, cells }, d.h);
    const room = tuning.roomTemp;
    s.bath = choice.plate;
    return {
      lattice: L, specimen,
      step() {
        s.status = s.time >= d.duration ? "done" : "warming";
        s.temperature = room + (choice.plate - room) * (1 - Math.exp(-s.time / d.lag));
        s.deltaT = s.temperature - room;
        s.voltage = smart ? d.couples * d.seebeck * s.deltaT : 0;
        // Hot at the bottom (on the plate), room temperature at the top.
        for (let i = 0; i < L.n; i++) {
          const f = 1 - L.cell[i * 3 + 1]! / Math.max(1, d.legHeight - 1);
          L.state[i * STATE_STRIDE + 9] = room + s.deltaT * f;
        }
      },
      sample: () => ({ strain: s.deltaT!, stress: s.voltage! }),
    };
  },
};

/** A steel blade pushed down into a cup of fluid. The fluid resists on
 *  both faces of the blade that are under the surface: its yield stress
 *  (in the field, for the smart fluid) plus its viscosity times the shear
 *  rate in the gap. */
function fluid(
  d: Omit<typeof data.mrFluid, "viscosity"> & { viscosity: Record<string, number> }, s: SmartState, smart: boolean, choice: { yieldStress: number },
): Rule {
  const [nx, ny, nz] = d.blade as [number, number, number];
  const { L, specimen } = lattice(boxGrid(nx, ny, nz, materialByName("mild steel").id), d.h);
  const eta = d.viscosity[s.material]!;
  const tau = (smart ? choice.yieldStress * 1000 : 0) + (eta * d.speed) / d.shearGap;
  const w = nx * d.h;
  s.stress = smart ? choice.yieldStress : 0;
  s.depth = 0; s.force = 0;
  let after = 0;
  return {
    lattice: L, specimen,
    step(dt) {
      const depth = Math.min(d.depth * d.h, d.speed * s.time);
      s.depth = depth * 1000;
      s.force = 2 * w * depth * tau;
      s.status = s.depth >= d.depth * d.h * 1000 && (after += dt) > 0.5 ? "done" : "pushing";
      for (let i = 0; i < L.n; i++) {
        const c = i * 3;
        place(L, i, L.cell[c]!, L.cell[c + 1]! - depth / d.h, L.cell[c + 2]!);
      }
    },
    sample: () => ({ strain: s.depth!, stress: s.force! }),
  };
}
