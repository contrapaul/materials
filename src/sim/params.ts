import tuning from "../../data/tuning.json";

// What one solver step needs besides the lattice. The experiment builds one
// of these per step; the WebGPU solver packs it into a uniform buffer with
// the layout in solver.wgsl (struct Params, 144 bytes).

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
  /** Heat field (P4). Simulated seconds of heat flow per step (0 = off);
   *  the heat clock runs apart from the motion clock (dt), so a test that
   *  takes minutes of heating runs in a few thousand steps. Keep it under
   *  stableHeatDt(lattice). */
  heatDt: number;
  /** Temperatures, C, that nodes with heat tag 1 and 2 are held at. */
  tempA: number;
  tempB: number;
  /** Air or bath temperature around the specimen, C, and the heat transfer
   *  coefficient to it through each open face, W/(m2 K) (0 = insulated). */
  envT: number;
  envRate: number;
  /** Temperature at which bonds are at their rest length, C. */
  refT: number;
  /** Voxel size, metres (the heat field needs it; the motion does not). */
  voxel: number;
  /** P11: a rigid ball, [x, y, z, radius] in lattice units; radius 0 is
   *  off. Free nodes whose cube overlaps it are pushed out from its centre.
   *  It always travels down (-y): each node reports the push it gave the
   *  ball along +y in out[2], so the experiment sums the load on it. */
  sphere: [number, number, number, number];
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
    heatDt: 0,
    tempA: tuning.roomTemp,
    tempB: tuning.roomTemp,
    envT: tuning.roomTemp,
    envRate: 0,
    refT: tuning.roomTemp,
    voxel: 0.001,
    sphere: [0, 0, 0, 0],
  };
}

export const PARAMS_BYTES = 144;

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
  f32[o + 23] = p.heatDt;
  f32[o + 24] = p.tempA;
  f32[o + 25] = p.tempB;
  f32[o + 26] = p.envT;
  f32[o + 27] = p.envRate;
  f32[o + 28] = p.refT;
  f32[o + 29] = p.voxel;
  f32.set(p.sphere, o + 32);
}
