import { SLOT_COUNT, type Lattice } from "./lattice";
import { materialById } from "./materials";

// The multimeter. Each node is a cube of its material; neighbouring cubes
// that share an intact face bond are joined by a resistor (conductance
// sigma h, sigma = 1 / resistivity, two materials in series where they
// meet). Two probe plates press on the lowest and highest faces along an
// axis, each joined to its end cubes through half a cube. The bar's
// resistance is 1 V over the current that flows, solved by conjugate
// gradients. A solid bar of one material gives exactly rho L / A; a crack
// right across it gives Infinity (no path).
//
// Pure, CPU only, double precision. Single-material specimens only for
// now: conductances of a metal and an insulator differ by about 1e20,
// which conjugate gradients cannot solve together.

/** Resistance between the two faces of the lattice across axis (0 x,
 *  1 y, 2 z), ohms. Infinity when no current can flow. */
export function resistance(lattice: Lattice, axis: 0 | 1 | 2): number {
  const { n, h, nbr, nodeU, cell } = lattice;
  const sigma = new Float64Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    sigma[i] = 1 / materialById(nodeU[i * 4]!).resistivity;
    lo = Math.min(lo, cell[i * 3 + axis]!);
    hi = Math.max(hi, cell[i * 3 + axis]!);
  }
  // Plate conductances: half a cube, 2 sigma h.
  const toA = new Float64Array(n), toB = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = cell[i * 3 + axis]!;
    if (c === lo) toA[i] = 2 * sigma[i]! * h;
    if (c === hi) toB[i] = 2 * sigma[i]! * h;
  }
  // Face conductance of slot s of node i, 0 when broken.
  const g = (i: number, s: number) => {
    const j = nbr[i * SLOT_COUNT + s]!;
    if (j < 0) return 0;
    const a = sigma[i]!, b = sigma[j]!;
    return ((2 * a * b) / (a + b)) * h;
  };
  // A V = rhs, with plate A at 1 V and plate B at 0 V.
  const apply = (v: Float64Array, out: Float64Array) => {
    for (let i = 0; i < n; i++) {
      let d = toA[i]! + toB[i]!, s = 0;
      for (let k = 0; k < 6; k++) {
        const gk = g(i, k);
        if (gk === 0) continue;
        d += gk;
        s += gk * v[nbr[i * SLOT_COUNT + k]!]!;
      }
      out[i] = d * v[i]! - s;
    }
  };
  // Nodes with no conductance at all (cut off from both plates and every
  // neighbour) would make A singular; they hold 0 V and carry nothing.
  const V = new Float64Array(n), r = new Float64Array(toA), p = new Float64Array(n), Ap = new Float64Array(n);
  apply(V, Ap);
  for (let i = 0; i < n; i++) r[i] = toA[i]! - Ap[i]!;
  p.set(r);
  let rr = dot(r, r);
  const stop = rr * 1e-24;
  for (let it = 0; it < 10 * n && rr > stop; it++) {
    apply(p, Ap);
    const pAp = dot(p, Ap);
    if (pAp <= 0) break;
    const a = rr / pAp;
    for (let i = 0; i < n; i++) {
      V[i] += a * p[i]!;
      r[i] -= a * Ap[i]!;
    }
    const rr2 = dot(r, r);
    const b = rr2 / rr;
    rr = rr2;
    for (let i = 0; i < n; i++) p[i] = r[i]! + b * p[i]!;
  }
  let current = 0;
  for (let i = 0; i < n; i++) current += toA[i]! * (1 - V[i]!);
  // A bar cut right across carries only rounding error.
  const full = toA.reduce((s, x) => s + x, 0);
  return current > full * 1e-9 ? 1 / current : Infinity;
}

function dot(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}
