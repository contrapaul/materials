import { prng } from "../sim/container";

// Dust for debris: a piece too big or too many to be a body is drawn as
// grains instead. Same look as the hardness bench's dust (src/specimen/
// dust.ts: small boxes, darker than the solid, they fall and pile on the
// bench), but not its code: debris grains work in world metres and land on
// a given surface height, they do not build a heap of their own.
//
// Pure (no three.js, no Rapier), so the tests run it headless.

export interface Grain {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rgb: [number, number, number];
  resting: boolean;
}

/** Landing height, world metres, under a point (the bench top or the floor). */
export type Surface = (x: number, z: number) => number;

export class Grains {
  grains: Grain[] = [];
  private rand: () => number;

  /** size: grain edge, m. gravity: m per s2. kick: largest start speed, m/s. */
  constructor(
    readonly max: number,
    readonly size: number,
    readonly gravity: number,
    readonly kick: number,
    seed: number,
  ) {
    this.rand = prng(seed);
  }

  /** A voxel at (x, y, z) went to dust: spawn its grains with a small kick. */
  spawn(x: number, y: number, z: number, rgb: [number, number, number], perVoxel: number) {
    for (let n = 0; n < perVoxel; n++) {
      const r = () => (this.rand() - 0.5) * 2 * this.kick;
      const j = () => (this.rand() - 0.5) * this.size;
      this.grains.push({
        x: x + j(), y: y + j(), z: z + j(),
        vx: r(), vy: Math.abs(r()), vz: r(),
        rgb, resting: false,
      });
    }
    while (this.grains.length > this.max) this.grains.shift();
  }

  step(dt: number, surface: Surface) {
    for (const g of this.grains) {
      if (g.resting) continue;
      g.vy -= this.gravity * dt;
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      const top = surface(g.x, g.z) + this.size / 2;
      if (g.y <= top && g.vy <= 0) {
        g.y = top;
        g.vx = g.vy = g.vz = 0;
        g.resting = true;
      }
    }
  }

  clear() {
    this.grains.length = 0;
  }
}
