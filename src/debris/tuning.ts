// Every tuning number for debris in one place (the project rule: numbers in
// data files, not scattered in code). data/ is lead-owned, so the numbers
// live here until the lead asks for them in data/*.json (docs/requests).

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
  /** Visual gravity for the dust grains, metres per s2 (world units). */
  grainGravity: number;
}

export const DEBRIS: DebrisTuning = {
  maxVoxels: 4000,
  maxPieces: 64,
  compoundMaxVoxels: 64,
  settleMs: 2000,
  friction: 0.6,
  restitution: 0.05,
  linearDamping: 2.5,
  angularDamping: 5,
  ccdSpeed: 3,
  launchCap: 2.5,
  spinCap: 15,
  grainSize: 0.45,
  grainDarken: 0.3,
  grainsPerVoxel: 1,
  maxGrains: 1500,
  grainGravity: 9.81,
};
