import bridges from "../../data/bridges.json";
import tuning from "../../data/tuning.json";
import { smoothRamp, type Experiment } from "./experiments";
import { buildLattice, STATE_STRIDE, type VoxelGrid } from "./lattice";
import { materialById } from "./materials";
import { defaultParams } from "./params";

// The bridge scene (things in action, started 2026-12-15): a scale-model
// bridge across a gap, held by the banks at both ends, and a loaded cart
// rolled across it. Unlike the mechanical benches (curves.ts) nothing here
// reads a curve: the voxels' own bonds bend, yield and break, so where a
// bridge fails depends on its shape as well as its material. Pure: no DOM.

export interface BridgeDesign {
  id: string;
  label: string;
  type: "slab" | "walls" | "warren" | "arch" | "custom";
  /** custom: the members a student built, between grid joints (builder). */
  joints?: Member[];
  height?: number;
  thickness?: number;
  bay?: number;
  rise?: number;
  hanger?: number;
}

export const BRIDGE_DESIGNS = bridges.designs as BridgeDesign[];
export const BRIDGE_LOADS: number[] = bridges.loads;
export const DEFAULT_BRIDGE_LOAD: number = bridges.defaultLoad;
export const RISING = bridges.rising;

type Segment = [number, number, number, number];

/** A member from joint (colA, rowA) to joint (colB, rowB) on the builder's
 *  grid: columns builder.joint voxels apart from the near bank, rows
 *  builder.joint voxels apart up from the deck. */
export type Member = [number, number, number, number];

export const BUILDER = bridges.builder;

/** Columns and rows of joints on the builder grid for a span. */
export function jointGrid(span: number = bridges.span): { cols: number; rows: number } {
  return { cols: Math.floor(span / BUILDER.joint) + 1, rows: BUILDER.rows + 1 };
}

/** A joint's position in voxels (x along the bridge, y up), on the deck's
 *  top row when row is 0. The last column sits on the far end of the span. */
export function jointAt(col: number, row: number, span: number = bridges.span): [number, number] {
  const x = Math.min(bridges.bank + col * BUILDER.joint, bridges.bank + span - 1);
  return [x, bridges.deck - 1 + row * BUILDER.joint];
}

/** The members with a-b added, or taken away if it is there already
 *  (either way round). A member from a joint to itself changes nothing. */
export function toggleMember(members: readonly Member[], a: [number, number], b: [number, number]): Member[] {
  if (a[0] === b[0] && a[1] === b[1]) return [...members];
  const same = (m: Member) => (m[0] === a[0] && m[1] === a[1] && m[2] === b[0] && m[3] === b[1]) || (m[0] === b[0] && m[1] === b[1] && m[2] === a[0] && m[3] === a[1]);
  return members.some(same) ? members.filter((m) => !same(m)) : [...members, [a[0], a[1], b[0], b[1]]];
}

/** A student's design from the builder. */
export function customDesign(joints: readonly Member[]): BridgeDesign {
  return { id: "custom", label: BUILDER.label, type: "custom", thickness: BUILDER.thickness, joints: [...joints] };
}

/** Voxels in a design's side frames (both sides), not counting the deck:
 *  what the builder's budget counts. */
export function frameVoxels(d: BridgeDesign, span: number = bridges.span): number {
  const g = bridgeGrid(d, 1, span);
  let n = 0;
  for (let z = 0; z < g.nz; z++) for (let y = bridges.deck; y < g.ny; y++) for (let x = 0; x < g.nx; x++) if (g.cells[x + g.nx * (y + g.ny * z)]) n++;
  return n;
}

/** The side frame of a design, as straight members in the x-y plane
 *  (x along the span, y up from the deck's top row), and its height. */
export function sideFrame(d: BridgeDesign, span: number = bridges.span): { members: Segment[]; height: number } {
  const { bank, deck } = bridges;
  const x0 = bank, x1 = bank + span - 1, top = deck - 1;
  const t = d.thickness ?? 2;
  if (d.type === "custom") {
    const m: Segment[] = (d.joints ?? []).map(([ca, ra, cb, rb]) => [...jointAt(ca, ra, span), ...jointAt(cb, rb, span)] as Segment);
    const top = Math.max(0, ...(d.joints ?? []).flatMap((j) => [j[1], j[3]]));
    return { members: m, height: top * BUILDER.joint + t };
  }
  if (d.type === "walls") {
    const H = d.height ?? 8;
    return { members: wall(0, x1 + bank, top + 1, top + H), height: H };
  }
  if (d.type === "warren") {
    const H = d.height ?? 14;
    const bays = Math.max(1, Math.round(span / (d.bay ?? 12)));
    const b = (x1 - x0) / bays;
    const low = top + t / 2 - 0.5, high = top + H - t / 2 + 0.5;
    const m: Segment[] = [];
    for (let i = 0; i < bays; i++) {
      const xa = x0 + i * b, xm = xa + b / 2, xb = xa + b;
      m.push([xa, low, xm, high], [xm, high, xb, low]);
      if (i > 0) m.push([xm - b, high, xm, high]);
    }
    return { members: m, height: H };
  }
  if (d.type === "arch") {
    const rise = d.rise ?? 24;
    const mid = (x0 + x1) / 2, half = (x1 - x0) / 2;
    const yAt = (x: number) => top + t / 2 + (rise - t) * (1 - ((x - mid) / half) ** 2);
    const m: Segment[] = [];
    for (let x = x0; x < x1; x++) m.push([x, yAt(x), x + 1, yAt(x + 1)]);
    // Hangers from the middle out, so the two halves match.
    const every = d.hanger ?? 8;
    for (let k = 0; mid + k * every <= x1 - every / 2; k++) {
      const left = Math.floor(mid - k * every), right = x0 + x1 - left;
      for (const x of left === right ? [left] : [left, right]) m.push([x, top, x, yAt(x)]);
    }
    return { members: m, height: rise };
  }
  return { members: [], height: 0 };
}

/** A solid wall as horizontal members, one per row. */
function wall(x0: number, x1: number, y0: number, y1: number): Segment[] {
  const m: Segment[] = [];
  for (let y = y0; y <= y1; y++) m.push([x0, y, x1, y]);
  return m;
}

/** The bridge's voxels: the deck across the whole width, and the side
 *  frame on both edges (thickness voxels deep), raised above the deck. */
export function bridgeGrid(d: BridgeDesign, materialId: number, span: number = bridges.span): VoxelGrid {
  const { bank, width, deck } = bridges;
  const nx = span + 2 * bank, nz = width;
  const { members, height } = sideFrame(d, span);
  const ny = deck + height;
  const t = d.thickness ?? 2;
  const cells = new Uint8Array(nx * ny * nz);
  const put = (x: number, y: number) => {
    if (x < 0 || x >= nx || y < 0 || y >= ny) return;
    for (let z = 0; z < nz; z++) if (y < deck || z < t || z >= nz - t) cells[x + nx * (y + ny * z)] = materialId;
  };
  for (let x = 0; x < nx; x++) for (let y = 0; y < deck; y++) put(x, y);
  const r = d.type === "walls" ? 0.5 : t / 2;
  for (const [ax, ay, bx, by] of members) {
    for (let x = Math.floor(Math.min(ax, bx) - r); x <= Math.ceil(Math.max(ax, bx) + r); x++)
      for (let y = Math.floor(Math.min(ay, by) - r); y <= Math.ceil(Math.max(ay, by) + r); y++)
        if (distToSegment(x, y, ax, ay, bx, by) <= r) put(x, y);
  }
  return { nx, ny, nz, cells };
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy;
  const u = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
  return Math.hypot(px - ax - u * dx, py - ay - u * dy);
}

export type BridgeResult = "loading" | "rolling" | "crossed" | "rising" | "held" | "collapsed";

export interface BridgeState {
  design: BridgeDesign;
  /** kg on the cart. A rising load: now, and once the bridge has collapsed,
   *  what it took to break it. */
  load: number;
  /** The load rises at mid-span until the bridge breaks; no crossing. */
  rising: boolean;
  /** The cart's wheel: [x, y, z, radius], lattice units. */
  cart: [number, number, number, number];
  result: BridgeResult;
  /** Deepest the cart has sunk below where it started, mm. */
  sink: number;
  /** The bridge's own mass, g. */
  mass: number;
}

export interface BridgeOptions {
  materialId: number;
  /** Index into BRIDGE_DESIGNS. */
  design: number;
  /** A built design (builder); when given, design is not used. */
  custom?: readonly Member[];
  /** kg on the cart; not used when rising. */
  load: number;
  /** Park the cart at mid-span and raise its load until the bridge breaks. */
  rising?: boolean;
  /** Tests only, to run in seconds: a shorter span (voxels), a faster
   *  cart (voxels per s), a shorter settle (steps), another damping. */
  span?: number;
  speed?: number;
  settle?: number;
  damping?: number;
}

export type BridgeExperiment = Experiment & { bridge: BridgeState };

/** The bridge, held by the banks (group 1: every voxel within bank of
 *  either end), and a cart rolled across it. The cart's weight is a dead
 *  load on the deck's top voxels under its wheels (cart.footprint, voxels
 *  along and across), shared by how much of each voxel the footprint
 *  covers, and carried by raising those voxels' gravity scale: the solver
 *  needs nothing new. The load is eased on over cart.settle steps, then the
 *  cart rolls to the far bank at cart.speed. It rides on the voxels it
 *  loads, so it sinks with the deck; sunk past collapse of the span, the
 *  bridge has failed. Samples: distance along the span, mm, against how
 *  far the cart has sunk, mm.
 *
 *  Rising: the cart starts at mid-span and stays there, and the load grows
 *  from the bridge's own weight, doubling every rising.double steps, until
 *  the bridge collapses or holds rising.most. It waits while the bridge is
 *  giving way, so the load at the collapse is the one that broke it. Samples: how far the cart has sunk, mm, against the load,
 *  kg; the load drops to 0 at the collapse. */
export function bridgeTest(o: BridgeOptions): BridgeExperiment {
  const { h, bank, deck, cart: c, collapse } = bridges;
  const speed = o.speed ?? c.speed, settle = o.settle ?? c.settle;
  const design = o.custom ? customDesign(o.custom) : BRIDGE_DESIGNS[o.design] ?? BRIDGE_DESIGNS[0]!;
  const span = o.span ?? bridges.span;
  const grid = bridgeGrid(design, o.materialId, span);
  const { nx, nz } = grid;
  const lattice = buildLattice(grid, h, (x) => (x < bank || x >= nx - bank ? 1 : 0));
  const params = defaultParams();
  params.globalDamping = o.damping ?? bridges.damping;
  const dt = params.dt;
  const m = materialById(o.materialId);
  const L = lattice;

  const r = c.radius;
  const [fx, fz] = c.footprint;
  const cz = (nz - 1) / 2;
  const x0 = bank + fx / 2, x1 = nx - bank - fx / 2;
  const y0 = deck - 0.5 + r;
  const rising = o.rising ?? false;
  const baseG = L.nodeF.slice();
  // The deck's top row under the wheel track, by column.
  const track: number[][] = Array.from({ length: nx }, () => []);
  for (let i = 0; i < L.n; i++) {
    const x = L.cell[i * 3]!, y = L.cell[i * 3 + 1]!, z = L.cell[i * 3 + 2]!;
    if (y === deck - 1 && Math.abs(z - cz) < fz / 2 && L.nodeU[i * 4 + 1] === 0) track[x]!.push(i);
  }

  const detached = new Uint8Array(L.n);
  const loaded = new Map<number, number>(); // node: how much of it the footprint covers
  let step = 0, after = 0, vy = 0, lastStep = 0, brokeAt = 0, lastSink = 0;
  let waiting = false; // rising: the bridge is giving way, hold the load
  const state: BridgeState = {
    design,
    load: rising ? RISING.start * L.n * h ** 3 * m.density : o.load,
    rising,
    cart: [rising ? (nx - 1) / 2 : x0, y0, cz, r],
    result: "loading",
    sink: 0,
    mass: L.n * h ** 3 * m.density * 1000,
  };

  /** Moves the weight to the voxels under the cart at x, w newtons. */
  function place(x: number, w: number) {
    for (const i of loaded.keys()) L.nodeF[i * 4 + 1] = baseG[i * 4 + 1]!;
    loaded.clear();
    const shares: [number, number][] = [];
    let total = 0;
    for (let col = Math.floor(x - fx / 2); col <= Math.ceil(x + fx / 2); col++) {
      const cover = Math.min(x + fx / 2, col + 0.5) - Math.max(x - fx / 2, col - 0.5);
      if (cover <= 0 || !track[col]) continue;
      for (const i of track[col]!) if (!detached[i]) { shares.push([i, cover]); total += cover; }
    }
    for (const [i, cover] of shares) {
      const f = (w * cover) / total;
      loaded.set(i, cover);
      // gravity scale = true mass / (inertial mass h); extra f / g of mass.
      L.nodeF[i * 4 + 1] = baseG[i * 4 + 1]! + (f / tuning.gravity) * L.nodeF[i * 4]!;
    }
    exp.nodeFChanged = true;
  }

  /** Where the loaded voxels are: the cart sits on them. */
  function ride(): number | null {
    let y = 0, total = 0;
    for (const [i, cover] of loaded) { y += L.state[i * STATE_STRIDE + 1]! * cover; total += cover; }
    return total > 0 ? y / total + 0.5 + r : null;
  }

  const exp: BridgeExperiment = {
    kind: "bridge",
    lattice: L,
    bridge: state,
    release: "free",
    units: rising ? { x: "mm", y: "kg" } : undefined,
    specimen: { area: (nx - 2 * bank) * nz * h * h, volume: L.n * h ** 3 },
    done: false,
    next() {
      step++;
      const cart = state.cart;
      if (state.result === "loading" && step > settle) state.result = rising ? "rising" : "rolling";
      if (state.result === "rising") {
        if (!waiting) state.load = Math.min(RISING.most, state.load * 2 ** (1 / RISING.double));
        if (state.load >= RISING.most) state.result = "held";
      }
      if (state.result === "rolling") {
        cart[0] = Math.min(x1, cart[0] + speed * dt);
        if (cart[0] >= x1) state.result = "crossed";
      }
      if ((state.result === "crossed" || state.result === "held") && ++after > 500) exp.done = true;
      if (state.result === "collapsed" && ++after > 1500) exp.done = true;
      return params;
    },
    read() {
      const cart = state.cart;
      const t0 = lastStep;
      lastStep = step;
      const y = ride();
      if (y === null) {
        // Nothing under it any more: it falls with the wreck.
        const t = (step - t0) * dt;
        vy -= (tuning.gravity / h) * t;
        cart[1] += vy * t;
      } else cart[1] = y;
      const sink = y0 - cart[1];
      state.sink = Math.max(state.sink, sink * h * 1000);
      if (state.result === "rising" && step > t0 && sink > 0) {
        // How fast the sag grows, against how fast the load does.
        const pace = (sink - lastSink) / sink / (step - t0) / (Math.LN2 / RISING.double);
        waiting = sink > RISING.ignore * span && pace > (waiting ? RISING.steady : RISING.givingWay);
      }
      lastSink = sink;
      if (state.result !== "collapsed" && sink > collapse * span) { state.result = "collapsed"; brokeAt = sink; after = 0; }
      if (state.result !== "collapsed" || loaded.size) place(cart[0], state.result === "collapsed" ? 0 : state.load * tuning.gravity * smoothRamp(step, settle));
      params.sphere = [0, 0, 0, 0];
      if (rising) {
        const broken = state.result === "collapsed";
        return { strain: Math.max(0, (broken ? brokeAt : sink) * h * 1000), stress: broken ? 0 : state.load * smoothRamp(step, settle) };
      }
      return { strain: (cart[0] - bank) * h * 1000, stress: Math.max(0, sink * h * 1000) };
    },
    detach(nodes) {
      for (const i of nodes) {
        detached[i] = 1;
        if (loaded.delete(i)) L.nodeF[i * 4 + 1] = baseG[i * 4 + 1]!;
      }
    },
  };
  place(state.cart[0], 0);
  return exp;
}
