import { SLOT_COUNT, STATE_STRIDE, type Lattice } from "./lattice";

// P11: the pieces a specimen has broken into. A piece (island) is a set of
// nodes joined by live bonds. Pure: no DOM, tested headless.

export interface Island {
  nodes: number[];
  /** True mass, kg. */
  mass: number;
  /** Centre of true mass, lattice units. */
  centre: [number, number, number];
  /** Holds a driven node (a grip, a support, the striker face). */
  pinned: boolean;
  /** What it carries away when released, at its true mass (see release). */
  velocity: [number, number, number];
  spin: [number, number, number];
}

/** Every piece, largest first. Velocity and spin are in m/s and rad/s. */
export function findIslands(L: Lattice): Island[] {
  const parent = new Int32Array(L.n);
  for (let i = 0; i < L.n; i++) parent[i] = i;
  const root = (i: number) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; }
    return i;
  };
  for (let i = 0; i < L.n; i++)
    for (let s = 0; s < SLOT_COUNT; s++) {
      const j = L.nbr[i * SLOT_COUNT + s]!;
      if (j > i) { const a = root(i), b = root(j); if (a !== b) parent[b] = a; }
    }
  const byRoot = new Map<number, number[]>();
  for (let i = 0; i < L.n; i++) {
    const r = root(i);
    let list = byRoot.get(r);
    if (!list) byRoot.set(r, (list = []));
    list.push(i);
  }
  return [...byRoot.values()].map((nodes) => release(L, nodes)).sort((a, b) => b.nodes.length - a.nodes.length);
}

/** A piece's mass, centre and the motion it leaves with. The solver gives
 *  every node extra inertial mass (mass scaling), so a loose piece moves in
 *  slow motion. Released, it keeps the momentum-carrying part of its
 *  kinetic energy but at its true mass: speed scales by
 *  sqrt(inertial mass / true mass). Spin is scaled the same way. */
export function release(L: Lattice, nodes: number[]): Island {
  const h = L.h;
  let mT = 0, mI = 0, cx = 0, cy = 0, cz = 0, px = 0, py = 0, pz = 0;
  let pinned = false;
  for (const i of nodes) {
    const inv = L.nodeF[i * 4]!;
    const inertial = 1 / (inv * h);
    const trueM = L.nodeF[i * 4 + 1]! / inv;
    const b = i * STATE_STRIDE;
    mT += trueM; mI += inertial;
    cx += trueM * L.state[b]!; cy += trueM * L.state[b + 1]!; cz += trueM * L.state[b + 2]!;
    px += inertial * L.state[b + 4]!; py += inertial * L.state[b + 5]!; pz += inertial * L.state[b + 6]!;
    if (L.nodeU[i * 4 + 1]! > 0) pinned = true;
  }
  const centre: [number, number, number] = [cx / mT, cy / mT, cz / mT];
  const k = Math.sqrt(mI / mT);
  // Lattice units per second to metres per second, then the mass rescale.
  const velocity: [number, number, number] = [(px / mI) * h * k, (py / mI) * h * k, (pz / mI) * h * k];
  // Spin: angular momentum about the centre over a scalar moment of
  // inertia (sum of m r squared, about a third of it per axis for a blob).
  let lx = 0, ly = 0, lz = 0, inertia = 0;
  const vx0 = px / mI, vy0 = py / mI, vz0 = pz / mI;
  for (const i of nodes) {
    const m = 1 / (L.nodeF[i * 4]! * h);
    const b = i * STATE_STRIDE;
    const rx = L.state[b]! - centre[0], ry = L.state[b + 1]! - centre[1], rz = L.state[b + 2]! - centre[2];
    const vx = L.state[b + 4]! - vx0, vy = L.state[b + 5]! - vy0, vz = L.state[b + 6]! - vz0;
    lx += m * (ry * vz - rz * vy); ly += m * (rz * vx - rx * vz); lz += m * (rx * vy - ry * vx);
    inertia += m * (rx * rx + ry * ry + rz * rz);
  }
  const w = inertia > 0 ? (3 * k) / (2 * inertia) : 0; // I per axis about 2/3 of sum m r2
  const spin: [number, number, number] = [lx * w, ly * w, lz * w];
  return { nodes, mass: mT, centre, pinned, velocity, spin };
}
