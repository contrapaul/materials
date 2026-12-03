import { prng } from "../sim/container";

// Dust from the hardness bench: voxels the scratch stylus cuts or the
// indenter knocks loose become small grains that fall, land and pile up
// like sand. Pure (no three.js), in the specimen's voxel units, tested
// headless. A grain that lands where a neighbouring spot is lower rolls
// down to it, so no step in a heap is taller than one grain: a 45 degree
// slope, near dry sand's.
// Capped: past max, the oldest grain goes.

export interface DustOptions {
  /** Most grains alive at once. */
  max: number;
  /** Grains per voxel removed. */
  perVoxel: number;
  /** Grain edge, voxels; also the heap's cell size and step. */
  size: number;
  /** Visual gravity, voxels per s2. */
  gravity: number;
  /** Largest random speed a new grain starts with, voxels per s. */
  kick: number;
  seed: number;
}

export interface Grain {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rgb: [number, number, number];
  resting: boolean;
}

/** Height of the solid surface (the block, or the bench beside it) under a
 *  point, voxel units. */
export type Ground = (x: number, z: number) => number;

const NEIGHBOURS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Dust {
  grains: Grain[] = [];
  /** Heap height above the ground per heap cell, "i,k". */
  private heap = new Map<string, number>();
  private rand: () => number;

  constructor(readonly o: DustOptions) {
    this.rand = prng(o.seed);
  }

  /** A voxel at (x, y, z) has crumbled: spawn its grains. */
  spawn(x: number, y: number, z: number, rgb: [number, number, number]) {
    const { kick, perVoxel, size } = this.o;
    for (let n = 0; n < perVoxel; n++) {
      const r = () => (this.rand() - 0.5) * 2;
      this.grains.push({
        x: x + r() * 0.3, y: y + r() * 0.3, z: z + r() * 0.3,
        vx: r() * kick, vy: Math.abs(r()) * kick, vz: r() * kick,
        rgb, resting: false,
      });
    }
    while (this.grains.length > this.o.max) {
      const g = this.grains.shift()!;
      if (g.resting) this.addHeap(this.key(g.x, g.z), -size);
    }
  }

  step(dt: number, ground: Ground) {
    const { gravity, size } = this.o;
    for (const g of this.grains) {
      if (g.resting) continue;
      g.vy -= gravity * dt;
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      const floor = this.surface(g.x, g.z, ground);
      if (g.y - size / 2 <= floor && g.vy <= 0) this.land(g, ground);
    }
  }

  private land(g: Grain, ground: Ground) {
    const s = this.o.size;
    let i = Math.floor(g.x / s), k = Math.floor(g.z / s);
    // Roll downhill while a neighbouring spot is lower.
    for (let tries = 0; tries < 16; tries++) {
      const here = this.surface((i + 0.5) * s, (k + 0.5) * s, ground);
      const start = Math.floor(this.rand() * 4);
      let moved = false;
      for (let n = 0; n < 4; n++) {
        const [di, dk] = NEIGHBOURS[(start + n) % 4]!;
        if (this.surface((i + di + 0.5) * s, (k + dk + 0.5) * s, ground) < here - 1e-9) { i += di; k += dk; moved = true; break; }
      }
      if (!moved) break;
    }
    g.x = (i + 0.5) * s; g.z = (k + 0.5) * s;
    g.y = this.surface(g.x, g.z, ground) + s / 2;
    g.vx = g.vy = g.vz = 0;
    g.resting = true;
    this.addHeap(`${i},${k}`, s);
  }

  private surface(x: number, z: number, ground: Ground): number {
    return ground(x, z) + (this.heap.get(this.key(x, z)) ?? 0);
  }

  private key(x: number, z: number): string {
    const s = this.o.size;
    return `${Math.floor(x / s)},${Math.floor(z / s)}`;
  }

  private addHeap(key: string, dh: number) {
    const v = (this.heap.get(key) ?? 0) + dh;
    if (v > 1e-9) this.heap.set(key, v);
    else this.heap.delete(key);
  }
}
