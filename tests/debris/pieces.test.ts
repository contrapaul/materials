import { describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  grainColour,
  partVolume,
  pieceCentre,
  pieceDensity,
  pieceFrame,
  pieceParts,
  planRelease,
  voxelOffsets,
  rotateVec,
  cap,
  worldPoint,
  type DebrisPiece,
} from "../../src/debris/pieces";
import { DEBRIS } from "../../src/debris/tuning";

function piece(cells: [number, number, number][], mass = 0.01, velocity: [number, number, number] = [0, 0, 0], spin: [number, number, number] = [0, 0, 0]): DebrisPiece {
  return {
    positions: cells,
    colours: cells.map(() => [0.5, 0.5, 0.5]),
    mass,
    velocity,
    spin,
  };
}

const cells = (n: number, x0 = 0): [number, number, number][] =>
  Array.from({ length: n }, (_, i) => [x0 + i, 0, 0] as [number, number, number]);

describe("planRelease", () => {
  it("keeps everything under the caps", () => {
    const plan = planRelease([piece(cells(10)), piece(cells(5))], DEBRIS.maxVoxels, DEBRIS.maxPieces);
    expect(plan.solids).toHaveLength(2);
    expect(plan.dust).toHaveLength(0);
  });

  it("caps total voxels and sends the smallest pieces to dust", () => {
    const big = piece(cells(3000));
    const mid = piece(cells(800));
    const small = piece(cells(300));
    const plan = planRelease([small, big, mid], 4000, 64);
    expect(plan.solids).toEqual([big, mid]);
    expect(plan.dust).toEqual([small]);
  });

  it("caps the number of pieces", () => {
    const many = Array.from({ length: 100 }, (_, i) => piece(cells(2, i * 3)));
    const plan = planRelease(many, 4000, 64);
    expect(plan.solids).toHaveLength(64);
    expect(plan.dust).toHaveLength(36);
  });

  it("turns everything to dust once the budget is used up", () => {
    const plan = planRelease([piece(cells(4)), piece(cells(2, 9))], 4000, 0);
    expect(plan.solids).toHaveLength(0);
    expect(plan.dust).toHaveLength(2);
  });

  it("drops empty and weightless pieces", () => {
    const plan = planRelease([piece([]), piece(cells(3), 0), piece(cells(4))], 4000, 64);
    expect(plan.solids).toHaveLength(1);
    expect(plan.dust).toHaveLength(0);
  });
});

describe("voxelOffsets", () => {
  it("draws every voxel of a piece too big for one collider per voxel", () => {
    const big = piece(cells(100));
    const off = voxelOffsets(big, 0.01);
    expect(off.length).toBe(300);
    let sx = 0;
    for (let i = 0; i < 100; i++) sx += off[i * 3]!;
    expect(Math.abs(sx)).toBeLessThan(1e-6); // centred on the piece
  });
});

describe("pieceCentre", () => {
  it("is the mean of the cells", () => {
    expect(pieceCentre(piece([[0, 0, 0], [2, 0, 0], [1, 3, 1]]))).toEqual([1, 1, 0.3333333333333333]);
  });
});

describe("pieceParts", () => {
  it("gives one box per voxel below the compound cap, about the centre", () => {
    const p = piece(cells(3)); // centre of mass at (1, 0, 0)
    const parts = pieceParts(p, 0.002, DEBRIS.compoundMaxVoxels);
    expect(parts).toHaveLength(3);
    expect(parts.map((q) => q.centre[0])).toEqual([-0.002, 0, 0.002]);
    for (const q of parts) expect(q.half).toEqual([0.001, 0.001, 0.001]);
  });

  it("gives the bounding box at or above the cap, centred on the mass", () => {
    const p = piece(cells(64)); // cells 0..63, centre (31.5, 0, 0)
    const parts = pieceParts(p, 1, DEBRIS.compoundMaxVoxels);
    expect(parts).toHaveLength(1);
    // Cells span -0.5 .. 63.5: a 64 long box, its middle at the centre of mass.
    expect(parts[0]!.half).toEqual([32, 0.5, 0.5]);
    expect(parts[0]!.centre).toEqual([0, 0, 0]);
  });

  it("gives nothing for an empty piece", () => {
    expect(pieceParts(piece([]), 1, 64)).toEqual([]);
  });
});

describe("pieceDensity", () => {
  it("scales the parts so the piece weighs what it says", () => {
    const p = piece(cells(7), 0.25);
    const parts = pieceParts(p, 0.01, 64);
    expect(partVolume(parts)).toBeCloseTo(7 * 1e-6, 12);
    expect(pieceDensity(p, parts) * partVolume(parts)).toBeCloseTo(0.25, 12);
  });

  it("is 0 for an empty piece", () => {
    expect(pieceDensity(piece([]), [])).toBe(0);
  });
});

describe("cap", () => {
  it("leaves a short vector alone and shortens a long one", () => {
    expect(cap([1, 2, 2], 10)).toEqual([1, 2, 2]);
    expect(cap([3, 0, 4], 5)).toEqual([3, 0, 4]);
    const c = cap([3, 0, 4], 2.5);
    expect(Math.hypot(c[0], c[1], c[2])).toBeCloseTo(2.5, 9);
  });
});

describe("grainColour", () => {
  it("darkens the solid's colour", () => {
    expect(grainColour([1, 0.5, 0.25], 0.3)).toEqual([0.7, 0.35, 0.175]);
  });
});

const qYaw90 = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

describe("rotateVec", () => {
  it("turns a vector by the quaternion", () => {
    const r = rotateVec([1, 0, 0], qYaw90);
    expect(r[0]).toBeCloseTo(0, 9);
    expect(r[1]).toBeCloseTo(0, 9);
    expect(r[2]).toBeCloseTo(-1, 9);
  });

  it("leaves a vector along the axis alone", () => {
    expect(rotateVec([0, 2, 0], qYaw90)).toEqual([0, 2, 0]);
  });
});

describe("worldPoint and pieceFrame", () => {
  it("scales and turns a lattice point into the room", () => {
    const p = worldPoint([1, 0, 0], qYaw90, [0.2, 0.92, -0.1], 0.004);
    expect(p[0]).toBeCloseTo(0.2, 9);
    expect(p[1]).toBeCloseTo(0.92, 9);
    expect(p[2]).toBeCloseTo(-0.104, 9);
  });

  it("starts a body at its cells' centre with the piece's speed and spin", () => {
    const f = pieceFrame(piece([[0, 0, 0], [1, 0, 0], [2, 0, 0]], 0.02, [10, -2, 0], [0, 3, 0]), qYaw90, [0.2, 0.92, -0.1], 0.004, 100, 100);
    expect(f.translation[0]).toBeCloseTo(0.2, 9);
    expect(f.translation[1]).toBeCloseTo(0.92, 9);
    expect(f.translation[2]).toBeCloseTo(-0.104, 9);
    expect(f.linvel[0]).toBeCloseTo(0, 9);
    expect(f.linvel[1]).toBeCloseTo(-2 * 0.004, 9);
    expect(f.linvel[2]).toBeCloseTo(-10 * 0.004, 9);
    expect(f.angvel).toEqual([0, 3, 0]);
  });

  it("keeps a piece thrown faster than the cap to the cap, in the same direction", () => {
    // 2000 lattice units per s at 0.004 m each would be 8 m/s: too fast to
    // see against the room's gravity, so it comes back at 2.5 m/s along x.
    const f = pieceFrame(piece([[0, 0, 0]], 0.02, [2000, 0, 0], [0, 0, 200]), qYaw90, [0, 0, 0], 0.004, 2.5, 15);
    expect(Math.hypot(...f.linvel)).toBeCloseTo(2.5, 6);
    expect(f.linvel[0]).toBeCloseTo(0, 6);
    expect(f.linvel[2]).toBeCloseTo(-2.5, 6); // the turned direction is kept
    expect(Math.hypot(...f.angvel)).toBeCloseTo(15, 6);
  });
});

// Rapier cannot step headless, but it does build colliders and their mass
// properties, which is what a piece's boxes and density have to get right.
describe("a piece in Rapier", () => {
  it("weighs what the piece says and balances on its centre", async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const scale = 0.004;
    const p = piece(cells(5), 0.02);
    const parts = pieceParts(p, scale, DEBRIS.compoundMaxVoxels);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
    for (const part of parts) {
      const desc = RAPIER.ColliderDesc.cuboid(...part.half)
        .setTranslation(...part.centre)
        .setDensity(pieceDensity(p, parts));
      world.createCollider(desc, body);
    }
    expect(body.mass()).toBeCloseTo(0.02, 6);
    // The parts balance about the body's origin: the body's own centre of
    // mass is its origin, so a piece spins about its middle, not an end.
    for (const axis of [0, 1, 2] as const) {
      const sum = parts.reduce((s, q) => s + q.centre[axis], 0);
      expect(Math.abs(sum)).toBeLessThan(1e-12);
    }
  });
});
