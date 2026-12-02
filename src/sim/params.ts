import tuning from "../../data/tuning.json";

// What one solver step needs besides the lattice. The experiment builds one
// of these per step; the WebGPU solver packs it into a uniform buffer with
// the layout in solver.wgsl (struct Params, 96 bytes).

export interface StepParams {
  dt: number;
  globalDamping: number;
  bondDamping: number;
  contactFactor: number;
  /** m/s2, applied with each node's true mass. */
  gravity: [number, number, number];
  /** Velocity of driven group 1 and group 2, lattice units per second. */
  group1Vel: [number, number, number];
  group2Vel: [number, number, number];
  /** Lattice units. A node's cube touches the floor below floorY + 0.5 and the platen above platenY - 0.5. */
  floorY: number;
  platenY: number;
  friction: number;
  variation: number;
  /** How hard plastic volume loss pushes back (0 = off). */
  plasticVolume: number;
  /** Extra tensile break strain per unit of squeeze beyond the bond's own
   *  break strain (squeeze: the two nodes' most compressed bond strain,
   *  averaged), so brittle solids do not split sideways under a load that
   *  squeezes them. 0 = off. */
  squeeze: number;
}

export function defaultParams(): StepParams {
  return {
    dt: tuning.dt,
    globalDamping: tuning.globalDamping,
    bondDamping: tuning.bondDamping,
    contactFactor: tuning.contactFactor,
    gravity: [0, -tuning.gravity, 0],
    group1Vel: [0, 0, 0],
    group2Vel: [0, 0, 0],
    floorY: -1e9,
    platenY: 1e9,
    friction: tuning.contactFriction,
    variation: tuning.strengthVariation,
    plasticVolume: tuning.plasticVolume,
    squeeze: tuning.squeeze,
  };
}

export const PARAMS_BYTES = 96;

export function packParams(p: StepParams, nodeCount: number, f32: Float32Array, u32: Uint32Array, offsetFloats: number) {
  const o = offsetFloats;
  f32[o] = p.dt;
  f32[o + 1] = p.globalDamping;
  f32[o + 2] = p.bondDamping;
  f32[o + 3] = p.contactFactor;
  f32.set(p.gravity, o + 4);
  f32.set(p.group1Vel, o + 8);
  f32.set(p.group2Vel, o + 12);
  f32[o + 16] = p.floorY;
  f32[o + 17] = p.platenY;
  f32[o + 18] = p.friction;
  f32[o + 19] = p.variation;
  f32[o + 20] = p.plasticVolume;
  u32[o + 21] = nodeCount;
  f32[o + 22] = p.squeeze;
}
