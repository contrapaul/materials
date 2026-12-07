// The pure half of debris: what a released piece is made of. No three.js and
// no Rapier here, so it runs headless in the tests.
//
// A piece is a set of voxels (lattice units, one voxel = 1) with a true mass.
// Its bodies are built in the model's own frame: the piece's centre of mass
// sits at the body's origin, each part is offset from it, and the bench's
// world matrix (scale + turn) is applied to the body, not to every part.

export interface DebrisPiece {
  /** Each voxel's position when released, lattice units (one voxel = 1). */
  positions: [number, number, number][];
  /** Each voxel's colour, 0..1. */
  colours: [number, number, number][];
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
