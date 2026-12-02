import { bondNoise, MAT_STRIDE, REST, SLOT_COUNT, STATE_STRIDE, type Lattice } from "./lattice";
import type { StepParams } from "./params";

// The reference solver: the same step as solver.wgsl, on the CPU. Tests run
// this one headless; the page uses it when WebGPU is missing.
//
// One step, for every node at once (Jacobi): read every position from the
// old state, write the node's new position into the next state. Each node
// owns its own 18 bond slots, and both ends of a bond compute the same
// strain from the same positions, so both make the same break and yield
// decisions without talking to each other.

export class CpuSolver {
  private next: Float32Array;

  constructor(readonly lattice: Lattice) {
    this.next = new Float32Array(lattice.state.length);
  }

  step(p: StepParams) {
    const L = this.lattice;
    const { nbr, plastic, nodeU, nodeF, mats, out } = L;
    const cur = L.state, nxt = this.next;
    const dt = p.dt;
    for (let i = 0; i < L.n; i++) {
      const b = i * STATE_STRIDE;
      const px = cur[b], py = cur[b + 1], pz = cur[b + 2];
      const vx = cur[b + 4], vy = cur[b + 5], vz = cur[b + 6];
      const mi = nodeU[i * 4], group = nodeU[i * 4 + 1], nb0 = nodeU[i * 4 + 2];
      const invM = nodeF[i * 4];
      const mo = mi * MAT_STRIDE;
      let fx = 0, fy = 0, fz = 0, intact = 0, util = 0, plSum = 0, eMin = 0;
      const pi = cur[b + 7];

      for (let s = 0; s < SLOT_COUNT; s++) {
        const k = i * SLOT_COUNT + s;
        const j = nbr[k];
        if (j < 0) continue;
        const c = j * STATE_STRIDE;
        const dx = cur[c] - px, dy = cur[c + 1] - py, dz = cur[c + 2] - pz;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const rest = REST[s];
        const jo = nodeU[j * 4] * MAT_STRIDE;
        // Brittle: a bond next to a crack is weaker, so the crack runs.
        const soften = Math.max(mats[mo + 7], mats[jo + 7]) * Math.max(cur[b + 3], cur[c + 3]);
        const v = (1 + p.variation * (2 * bondNoise(i, j) - 1)) * Math.max(0.1, 1 - soften);
        // Squeezed nodes hold their bonds together for longer in tension: in
        // a spring lattice a squashed block's sideways bonds stretch (by a
        // quarter of the squash inside, nearly all of it at the corners) even
        // though nothing pulls on it. A node's squeeze is its most compressed
        // bond strain from the last step, read from both ends, so both ends
        // still make the same break decision.
        // Only squeeze beyond the break strain counts: a bar pulled apart is
        // squeezed sideways too (by a quarter of its stretch), and that must
        // not make it stronger in tension.
        const bT = Math.min(mats[mo + 3], mats[jo + 3]);
        const sq = p.squeeze * Math.max(0, 0.5 * (cur[b + 8] + cur[c + 8]) - bT);
        const breakT = (bT + sq) * v;
        const breakC = Math.min(mats[mo + 5], mats[jo + 5]) * v;
        const e = (len - rest) / rest;
        if (e > breakT || e < -breakC) {
          nbr[k] = -1;
          continue;
        }
        const kL = Math.min(mats[mo], mats[jo]);
        const y0 = Math.min(mats[mo + 1], mats[jo + 1]);
        const hard = Math.min(mats[mo + 2], mats[jo + 2]);
        const yC = Math.min(mats[mo + 4], mats[jo + 4]);
        const pl = yieldBond(e, plastic[k], y0, yC, hard);
        plastic[k] = pl;
        const ee = e - pl;
        const lim = (ee >= 0 ? y0 : yC) + hard * Math.abs(pl);
        util = Math.max(util, Math.abs(ee) / lim);

        const nx = dx / len, ny = dy / len, nz = dz / len;
        const invMj = nodeF[j * 4];
        const damp = p.bondDamping * 2 * Math.sqrt(kL * 2 / (invM + invMj));
        const dv = (cur[c + 4] - vx) * nx + (cur[c + 5] - vy) * ny + (cur[c + 6] - vz) * nz;
        // Plastic flow keeps volume: nodes whose bonds have shrunk plastically
        // push their neighbours apart, so a squashed block bulges. Compression
        // only: in tension the same push made metals far too strong. The push
        // is in units of the bond's compressive yield strain, so it stays in
        // proportion to how easily each material flows (a flat push made
        // squashed steel read about 1.8 times its table strength).
        const f = kL * rest * (ee - p.plasticVolume * yC * 0.5 * (pi + cur[c + 7])) + damp * dv;
        plSum += 1 + pl;
        eMin = Math.min(eMin, e);
        fx += f * nx; fy += f * ny; fz += f * nz;
        intact++;
      }

      const o = i * 4;
      if (group > 0) {
        const gv = group === 1 ? p.group1Vel : p.group2Vel;
        nxt[b] = px + gv[0] * dt; nxt[b + 1] = py + gv[1] * dt; nxt[b + 2] = pz + gv[2] * dt;
        nxt[b + 4] = gv[0]; nxt[b + 5] = gv[1]; nxt[b + 6] = gv[2];
        out[o] = fx; out[o + 1] = fy; out[o + 2] = fz;
      } else {
        const kc = p.contactFactor * mats[mo];
        const floorF = Math.max(0, p.floorY - (py - 0.5)) * kc;
        const platenF = Math.max(0, py + 0.5 - p.platenY) * kc;
        fy += floorF - platenF;
        const gs = nodeF[i * 4 + 1];
        const keep = 1 - p.globalDamping;
        let nvx = (vx + (fx * invM + p.gravity[0] * gs) * dt) * keep;
        const nvy = (vy + (fy * invM + p.gravity[1] * gs) * dt) * keep;
        let nvz = (vz + (fz * invM + p.gravity[2] * gs) * dt) * keep;
        if (floorF > 0 || platenF > 0) {
          nvx *= 1 - p.friction;
          nvz *= 1 - p.friction;
        }
        nxt[b] = px + nvx * dt; nxt[b + 1] = py + nvy * dt; nxt[b + 2] = pz + nvz * dt;
        nxt[b + 4] = nvx; nxt[b + 5] = nvy; nxt[b + 6] = nvz;
        out[o] = platenF; out[o + 1] = floorF; out[o + 2] = 0;
      }
      out[o + 3] = util;
      nxt[b + 3] = nb0 > 0 ? 1 - intact / nb0 : 0;
      nxt[b + 7] = intact > 0 ? Math.max(0, 1 - (plSum / intact) ** 3) : 0;
      nxt[b + 8] = -eMin;
    }
    L.state = nxt;
    this.next = cur;
  }
}

/** New plastic strain of a bond at total strain e. Elastic strain may reach
 *  y0 (tension) or yC (compression), plus hard for each unit of plastic
 *  strain already taken; anything beyond becomes plastic. */
export function yieldBond(e: number, p: number, y0: number, yC: number, hard: number): number {
  const ee = e - p;
  if (ee > y0 + hard * Math.abs(p)) {
    const q = (e - y0) / (1 + hard);
    return q >= 0 ? q : (e - y0) / (1 - hard);
  }
  if (ee < -(yC + hard * Math.abs(p))) {
    const q = (e + yC) / (1 + hard);
    return q <= 0 ? q : (e + yC) / (1 - hard);
  }
  return p;
}
