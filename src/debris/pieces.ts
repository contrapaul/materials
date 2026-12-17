// The pure half of debris: what a released piece is made of. No three.js and
// no Rapier here, so it runs headless in the tests.
//
// A piece is a set of voxels (lattice units, one voxel = 1) with a true mass.
// Its bodies are built in the model's own frame: the piece's centre of mass
// sits at the body's origin, each part is offset from it, and the bench's
// world matrix (scale + turn) is applied to the body, not to every part.

import type { Finish } from "../sim/materials";

export interface DebrisPiece {
  /** Each voxel's position when released, lattice units (one voxel = 1). */
  positions: [number, number, number][];
  /** Each voxel's colour, 0..1. */
  colours: [number, number, number][];
  /** Each voxel's finish; solid and matt if left out. */
  finishes?: Finish[];
  /** True mass, kg. */
  mass: number;
  /** Speed at release, lattice units per second (already rescaled to the
   *  true mass), and spin, rad/s, both in the lattice's own axes. */
  velocity: [number, number, number];
  spin: [number, number, number];
}

/** One box of a piece, in metres, in the model's frame (about the piece's
 *  centre of mass). */
export interface Part {
  centre: [number, number, number];
  half: [number, number, number];
}

export interface ReleasePlan {
  /** Pieces that become solid bodies, largest first. */
  solids: DebrisPiece[];
  /** Pieces over the caps, drawn as dust instead. */
  dust: DebrisPiece[];
}

/** Every voxel dropped (empty pieces) goes, and the caps are applied: at
 *  most `maxPieces` pieces and `maxVoxels` voxels in total, keeping the
 *  largest pieces as solids. */
export function planRelease(pieces: DebrisPiece[], maxVoxels: number, maxPieces: number): ReleasePlan {
  const usable = pieces.filter((p) => p.positions.length > 0 && p.mass > 0);
  const bySize = [...usable].sort((a, b) => b.positions.length - a.positions.length);
  const solids: DebrisPiece[] = [];
  const dust: DebrisPiece[] = [];
  let voxels = 0;
  for (const p of bySize) {
    const n = p.positions.length;
    if (solids.length >= maxPieces || voxels + n > maxVoxels) dust.push(p);
    else {
      solids.push(p);
      voxels += n;
    }
  }
  return { solids, dust };
}

/** Centre of mass: every voxel carries the same mass, so it is the mean. */
export function pieceCentre(piece: DebrisPiece): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (const q of piece.positions) { x += q[0]; y += q[1]; z += q[2]; }
  const n = piece.positions.length || 1;
  return [x / n, y / n, z / n];
}

/** The piece's boxes, metres, about its centre of mass: one cuboid per
 *  voxel up to `compoundMaxVoxels`, then the piece's bounding box (a heap
 *  of per-voxel colliders costs the solver for no visible gain). */
/** Where each voxel is drawn in its body's frame, metres: every voxel,
 *  however the piece is collided (a big piece collides as one box but is
 *  still drawn voxel by voxel). */
export function voxelOffsets(piece: DebrisPiece, scale: number): Float32Array {
  const c = pieceCentre(piece);
  const out = new Float32Array(piece.positions.length * 3);
  piece.positions.forEach((q, i) => {
    for (let a = 0; a < 3; a++) out[i * 3 + a] = (q[a]! - c[a]!) * scale;
  });
  return out;
}

export function pieceParts(piece: DebrisPiece, scale: number, compoundMaxVoxels: number): Part[] {
  const cells = piece.positions;
  const c = pieceCentre(piece);
  if (!cells.length) return [];
  if (cells.length < compoundMaxVoxels) {
    const h = scale / 2;
    return cells.map((q) => ({
      centre: [(q[0] - c[0]) * scale, (q[1] - c[1]) * scale, (q[2] - c[2]) * scale],
      half: [h, h, h],
    }));
  }
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const q of cells)
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a]!, q[a] - 0.5);
      max[a] = Math.max(max[a]!, q[a] + 0.5);
    }
  const half: [number, number, number] = [
    ((max[0] - min[0]) / 2) * scale,
    ((max[1] - min[1]) / 2) * scale,
    ((max[2] - min[2]) / 2) * scale,
  ];
  const centre: [number, number, number] = [
    ((min[0] + max[0]) / 2 - c[0]) * scale,
    ((min[1] + max[1]) / 2 - c[1]) * scale,
    ((min[2] + max[2]) / 2 - c[2]) * scale,
  ];
  return [{ centre, half }];
}

/** Total volume of the parts, m3. */
export function partVolume(parts: Part[]): number {
  let v = 0;
  for (const p of parts) v += 8 * p.half[0] * p.half[1] * p.half[2];
  return v;
}

/** Density that gives the whole piece its true mass, kg per m3. */
export function pieceDensity(piece: DebrisPiece, parts: Part[]): number {
  const v = partVolume(parts);
  return v > 0 ? piece.mass / v : 0;
}

/** Grain colour for a piece that went to dust: its voxel colour darkened. */
export function grainColour(rgb: [number, number, number], darken: number): [number, number, number] {
  const k = 1 - darken;
  return [rgb[0] * k, rgb[1] * k, rgb[2] * k];
}

/** A turn (unit quaternion), and where the model's lattice sits in the room. */
export interface Quat { x: number; y: number; z: number; w: number }

export type Vec3 = [number, number, number];

/** v turned by q: v + 2q.w(q.xyz x v) + 2 q.xyz x (q.xyz x v). */
export function rotateVec(v: Vec3, q: Quat): Vec3 {
  const [qx, qy, qz] = [q.x, q.y, q.z];
  const tx = 2 * (qy * v[2] - qz * v[1]);
  const ty = 2 * (qz * v[0] - qx * v[2]);
  const tz = 2 * (qx * v[1] - qy * v[0]);
  return [
    v[0] + q.w * tx + (qy * tz - qz * ty),
    v[1] + q.w * ty + (qz * tx - qx * tz),
    v[2] + q.w * tz + (qx * ty - qy * tx),
  ];
}

/** Where a lattice point is drawn: turned, scaled to metres, moved. */
export function worldPoint(p: Vec3, q: Quat, origin: Vec3, scale: number): Vec3 {
  const r = rotateVec([p[0] * scale, p[1] * scale, p[2] * scale], q);
  return [r[0] + origin[0], r[1] + origin[1], r[2] + origin[2]];
}

/** How a piece's body starts: at its cells' centre, with the piece's own
 *  speed and spin, both turned into the room's axes and scaled to metres. */
export interface Frame {
  translation: Vec3;
  linvel: Vec3;
  angvel: Vec3;
}

export function pieceFrame(piece: DebrisPiece, q: Quat, origin: Vec3, scale: number, launchCap: number, spinCap: number): Frame {
  return {
    translation: worldPoint(pieceCentre(piece), q, origin, scale),
    linvel: cap(rotateVec([piece.velocity[0] * scale, piece.velocity[1] * scale, piece.velocity[2] * scale], q), launchCap),
    angvel: cap(rotateVec(piece.spin, q), spinCap),
  };
}

/** A vector with its length kept at or under a limit. */
export function cap(v: Vec3, limit: number): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > limit)) return v; // NaN stays NaN-free: (NaN > limit) is false
  const k = limit / len;
  return [v[0] * k, v[1] * k, v[2] * k];
}
