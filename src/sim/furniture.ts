import furniture from "../../data/furniture.json";
import tuning from "../../data/tuning.json";
import { smoothRamp, type Experiment } from "./experiments";
import { buildLattice, STATE_STRIDE, type VoxelGrid } from "./lattice";
import { materialById, setSheetMaterial, SHEET_IDS, type Material } from "./materials";
import { defaultParams } from "./params";

// The furniture scene (things in action, started 2026-12-16): a chair that
// somebody sits on, leans back in or rocks from side to side. Like the
// bridge, nothing here reads a curve: the voxels' own bonds bend, yield and
// break, and a chair mostly fails where its parts are joined. Pure: no DOM.
//
// Lattice axes: x across the chair, y up, z from its back (0) to its front.

export const FURNITURE = furniture;
const JOINT = SHEET_IDS[0];

export interface ChairDesign { id: string; label: string; legs: string; back?: boolean; rails?: boolean }
export const CHAIR_DESIGNS = furniture.designs as ChairDesign[];

/** What a joint is made of: the same material, holding only a share of its
 *  strength in tension, and snapping instead of stretching. */
export function jointOf(m: Material, share: number): Material {
  return { ...m, yield: m.uts * share, uts: m.uts * share, elongation: 0 };
}

/** The chair's voxels. joint: the material id where two parts meet (one
 *  layer of voxels at the end of the part that is joined on). */
export function chairGrid(d: ChairDesign, t: number, id: number, joint: number): VoxelGrid {
  const s = furniture.size;
  const nx = s.width, nz = s.depth, top = s.seat + s.board;
  const ny = top + (d.back ? s.back : 0);
  const cells = new Uint8Array(nx * ny * nz);
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: number) => {
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cells[x + nx * (y + ny * z)] = m;
  };
  box(0, nx, s.seat, top, 0, nz, id);
  const sides = [[0, t], [nx - t, nx]] as const;
  for (const [a, b] of sides) {
    const legs = d.legs === "sides" ? [[0, nz]] : d.legs === "front" ? [[nz - t, nz]] : [[0, t], [nz - t, nz]];
    for (const [z0, z1] of legs) {
      box(a, b, 0, s.seat - 1, z0!, z1!, id);
      box(a, b, s.seat - 1, s.seat, z0!, z1!, joint);
    }
    // Two front legs stand on runners along the floor.
    if (d.legs === "front") box(a, b, 0, t, 0, nz - t, id);
    if (d.rails) {
      box(a, b, s.rail, s.rail + t, t, nz - t, joint);
      box(a, b, s.rail, s.rail + t, t + 1, nz - t - 1, id);
    }
    if (d.back) {
      box(a, b, top, top + 1, 0, t, joint);
      box(a, b, top + 1, ny, 0, t, id);
    }
  }
  if (d.rails) for (const z0 of [0, nz - t]) {
    box(t, nx - t, s.rail, s.rail + t, z0, z0 + t, joint);
    box(t + 1, nx - t - 1, s.rail, s.rail + t, z0, z0 + t, id);
  }
  if (d.back) for (const [y, tall] of s.slats) {
    box(t, nx - t, top + y!, top + y! + tall!, 0, 2, joint);
    box(t + 1, nx - t - 1, top + y!, top + y! + tall!, 0, 2, id);
  }
  return { nx, ny, nz, cells };
}

export interface FurnitureState {
  design: ChairDesign;
  /** kg on the seat. A rising load: now, and once the chair has collapsed,
   *  what it took to break it. */
  load: number;
  rising: boolean;
  result: "sitting" | "moving" | "rising" | "held" | "collapsed";
  /** How far the sitter leans now, degrees: back, and to the side. */
  lean: [number, number];
  /** Where the seat's loaded middle is now, [x, y, z] of its top face. */
  seat: [number, number, number];
  /** How far the seat has moved, at worst, mm. */
  moved: number;
  /** The chair's mass, kg, and what its material costs, US dollars. */
  mass: number;
  cost: number;
}

export interface FurnitureOptions {
  materialId: number;
  /** Index into CHAIR_DESIGNS. */
  design: number;
  /** Leg thickness, voxels. */
  thickness: number;
  /** Index into FURNITURE.joints. */
  joint: number;
  /** Index into FURNITURE.moves. */
  move: number;
  /** kg; not used when rising. */
  load: number;
  rising?: boolean;
}

export type FurnitureExperiment = Experiment & { furniture: FurnitureState };

/** The chair on the floor, its feet held by stops as chair tests do, and the
 *  sitter as a dead load on the seat (and on the back, when leaning on it),
 *  carried by raising those voxels' gravity scale. Leaning turns gravity:
 *  the same as tipping chair and sitter together, with nothing to slide. The
 *  load is eased on, then the sitter moves; rising, the sitter moves at once
 *  and the load doubles every rising.double steps until the chair collapses,
 *  waiting while it gives way (see the bridge). Samples: how far the seat
 *  has moved, mm, against the load, kg. */
export function furnitureTest(o: FurnitureOptions): FurnitureExperiment {
  const { h, rising: RISE, settle, swing, hold } = furniture;
  const m = materialById(o.materialId);
  const design = CHAIR_DESIGNS[o.design]!, joint = furniture.joints[o.joint]!, move = furniture.moves[o.move]!;
  const rising = o.rising ?? false;
  setSheetMaterial(JOINT, jointOf(m, joint.share));
  const grid = chairGrid(design, o.thickness, o.materialId, joint.share < 1 ? JOINT : o.materialId);
  const L = buildLattice(grid, h, (_x, y) => (y === 0 ? 1 : 0));
  const params = defaultParams();
  params.globalDamping = furniture.damping;

  const { size, pad } = furniture;
  const top = size.seat + size.board;
  const onSeat: number[] = [], onBack: number[] = [];
  const inPad = (v: number, n: number) => Math.abs(v - (n - 1) / 2) < pad / 2;
  for (let i = 0; i < L.n; i++) {
    const x = L.cell[i * 3]!, y = L.cell[i * 3 + 1]!, z = L.cell[i * 3 + 2]!;
    if (y === top - 1 && inPad(x, grid.nx) && inPad(z, grid.nz)) onSeat.push(i);
    if (design.back && y >= top + size.slats[0]![0]! && z === 1 && inPad(x, grid.nx)) onBack.push(i);
  }
  const backShare = move.id === "back" && onBack.length ? furniture.backShare : 0;
  const baseG = L.nodeF.slice();
  const detached = new Uint8Array(L.n);
  const mass = L.n * h ** 3 * m.density;
  const middle: [number, number, number] = [(grid.nx - 1) / 2, top - 0.5, (grid.nz - 1) / 2];
  let step = 0, lastStep = 0, after = 0, fall = 0, last = 0, waiting = false, turn = 0;
  let firm = false, markStep = 0, markMoved = 0; // has the seat stopped moving?
  const state: FurnitureState = {
    design, load: rising ? RISE.start * mass : o.load, rising, result: "sitting",
    lean: [0, 0], seat: [...middle], moved: 0, mass, cost: mass * m.cost,
  };

  function place(kg: number) {
    const put = (nodes: number[], share: number) => {
      for (const i of nodes) L.nodeF[i * 4 + 1] = baseG[i * 4 + 1]! + (detached[i] ? 0 : (kg * share / nodes.length) * L.nodeF[i * 4]!);
    };
    put(onSeat, 1 - backShare);
    if (backShare) put(onBack, backShare);
    exp.nodeFChanged = true;
  }

  const exp: FurnitureExperiment = {
    kind: "furniture",
    lattice: L,
    furniture: state,
    specimen: { area: (pad * h) ** 2, volume: L.n * h ** 3 },
    done: false,
    next() {
      step++;
      const r = state.result;
      if (r === "sitting" && step > settle) state.result = rising ? "rising" : "moving";
      if (r === "rising") {
        if (!waiting) state.load = Math.min(RISE.most, state.load * 2 ** (1 / RISE.double));
        if (state.load >= RISE.most) state.result = "held";
      }
      if (r === "rising" || r === "moving") {
        turn++;
        if (move.id === "back") state.lean[0] = move.lean * smoothRamp(turn, swing);
        if (move.id === "rock") state.lean[1] = move.lean * Math.sin((turn / swing) * Math.PI);
        const least = (move.lean ? 2 * swing : 0) + hold;
        if (r === "moving" && turn >= least && (firm || turn >= least + furniture.patience)) state.result = "held";
      }
      if (state.result === "held" && ++after > 200) exp.done = true;
      if (state.result === "collapsed" && ++after > furniture.wreck) exp.done = true;
      const [b, s] = state.result === "collapsed" ? [0, 0] : state.lean.map((d) => (d * Math.PI) / 180) as [number, number];
      const g = tuning.gravity;
      params.gravity = [g * Math.sin(s), -g * Math.cos(b) * Math.cos(s), -g * Math.sin(b)];
      return params;
    },
    read() {
      const steps = step - lastStep;
      lastStep = step;
      let x = 0, y = 0, z = 0, n = 0;
      for (const i of onSeat) if (!detached[i]) {
        x += L.state[i * STATE_STRIDE]!; y += L.state[i * STATE_STRIDE + 1]!; z += L.state[i * STATE_STRIDE + 2]!; n++;
      }
      const broken = state.result === "collapsed";
      if (n && !broken) state.seat = [x / n, y / n + 0.5, z / n];
      else {
        // Nothing to sit on: the sitter drops to the floor.
        const t = steps * params.dt;
        fall += (tuning.gravity / h) * t;
        state.seat[1] = Math.max(0, state.seat[1] - fall * t);
      }
      const now = Math.hypot(state.seat[0] - middle[0], state.seat[1] - middle[1], state.seat[2] - middle[2]);
      if (!broken) {
        state.moved = Math.max(state.moved, now * h * 1000);
        if (state.result === "rising" && steps > 0 && now > 0) {
          const pace = (now - last) / now / steps / (Math.LN2 / RISE.double);
          waiting = now > RISE.ignore * size.seat && pace > (waiting ? RISE.steady : RISE.givingWay);
        }
        last = now;
        if (step - markStep >= 1000) {
          firm = state.moved - markMoved <= furniture.still * state.moved;
          markStep = step; markMoved = state.moved;
        }
        if (now > furniture.collapse * size.seat) {
          state.result = "collapsed";
          after = 0;
          exp.release = "split";
        }
      }
      const kg = state.result === "collapsed" ? 0 : state.load * smoothRamp(step, settle);
      place(kg);
      // Once broken the graph stops where it broke, not where the sitter lands.
      return { strain: state.result === "collapsed" ? state.moved : now * h * 1000, stress: kg };
    },
    detach(nodes) { for (const i of nodes) detached[i] = 1; },
  };
  place(0);
  return exp;
}
