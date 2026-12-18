import data from "../../data/debris.json";

// Every tuning number for debris, from data/debris.json (the project rule:
// numbers in data files). This file says what each one means.

export interface DebrisTuning {
  /** Most debris voxels alive at once (one instance each). */
  maxVoxels: number;
  /** Most separate pieces alive at once. */
  maxPieces: number;
  /** A piece of at most this many voxels gets one cuboid per voxel; a
   *  larger one gets its bounding box. */
  compoundMaxVoxels: number;
  /** A body asleep this long is frozen (kinematic): settled heaps cost
   *  nothing. Milliseconds. */
  settleMs: number;
  /** Collider friction and bounciness of a broken piece. */
  friction: number;
  restitution: number;
  /** Velocity damping, so pieces stop sliding rather than skating: grit
   *  on a bench does not coast, and a piece that keeps sliding never
   *  sleeps, so it never freezes. */
  linearDamping: number;
  angularDamping: number;
  /** Pieces thrown faster than this (m/s) get continuous collision
   *  detection, so a fast shard cannot tunnel through the bench. */
  ccdSpeed: number;
  /** Most a piece can leave at, m/s, and spin, rad/s. The model is drawn
   *  tens of times larger than the specimen is, so a piece's own speed at
   *  that scale is far past anything the room's gravity can show: without
   *  a cap the shards are out of the room in a frame. The cap keeps the
   *  direction and the spin, and reads as a piece thrown by hand. */
  launchCap: number;
  spinCap: number;
  /** Dust fallback: grain edge in lattice units, and how much darker than
   *  the solid it is drawn (0..1). Matches the hardness bench's look. */
  grainSize: number;
  grainDarken: number;
  /** Grains spawned per voxel that goes to dust. */
  grainsPerVoxel: number;
  /** Most dust grains drawn at once. */
  maxGrains: number;
  /** Visual gravity for the dust grains and chips, lattice units per s2,
   *  and the largest speed they start with, lattice units per s. The same
   *  as the hardness bench's dust (data/rigs.json "dust"), so they scatter
   *  the same way. */
  grainGravity: number;
  grainKick: number;
  /** Chips thrown from each cracked voxel of a brittle piece. */
  chipsPerVoxel: number;
  /** Sparks from metal pieces and dust puffs from the rest (G7); see the
   *  "_effects" note in data/debris.json. */
  sparks: { max: number; perPiece: number; speed: number; gravity: number; life: [number, number]; size: number; colour: string; glow: number };
  puffs: { max: number; radius: [number, number]; life: number; rise: number; opacity: number; lighten: number };
}

export const DEBRIS: DebrisTuning = data as unknown as DebrisTuning;
