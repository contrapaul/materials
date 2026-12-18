import { prng } from "../sim/container";

// Sparks and dust puffs for debris: a strike throws sparks that arc and
// bounce on the floor, a break breathes a puff that rises and widens.
// Pools work in world metres and keep a hard cap, oldest first.
//
// Pure (no three.js, no Rapier), so the tests run it headless.

export interface Spark {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Seconds left; removed at 0. */
  life: number;
  /** Seconds it started with, for fading. */
  span: number;
}

export class Sparks {
  sparks: Spark[] = [];
  private rand: () => number;

  /** max: cap. speed: largest start speed, m/s. gravity: m/s2.
   *  life: [shortest, longest] seconds. */
  constructor(
    readonly max: number,
    readonly speed: number,
    readonly gravity: number,
    readonly life: [number, number],
    seed: number,
  ) {
    this.rand = prng(seed);
  }

  /** n sparks from (x, y, z), thrown in random directions biased upward
   *  (vy >= 0 at the start), speed between 0.4 and 1 of `speed`. */
  spawn(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) {
      // Uniform direction over the upper hemisphere: azimuth and elevation.
      const az = this.rand() * Math.PI * 2;
      const el = Math.acos(1 - this.rand()); // 0..pi/2, up
      const sp = this.speed * (0.4 + 0.6 * this.rand());
      const span = this.life[0] + (this.life[1] - this.life[0]) * this.rand();
      this.sparks.push({
        x, y, z,
        vx: Math.sin(el) * Math.cos(az) * sp,
        vy: Math.cos(el) * sp,
        vz: Math.sin(el) * Math.sin(az) * sp,
        life: span, span,
      });
    }
    while (this.sparks.length > this.max) this.sparks.shift();
  }

  /** Moves and ages every spark; sparks under the floor height `floorY`
   *  bounce once (vy = -vy * 0.3, vx and vz halved) and keep ageing.
   *  Removes sparks whose life is used up. */
  step(dt: number, floorY: number) {
    for (const s of this.sparks) {
      s.vy -= this.gravity * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < floorY && s.vy < 0) {
        s.vy = -s.vy * 0.3;
        s.vx *= 0.5; s.vz *= 0.5;
      }
      s.life -= dt;
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
  }

  clear() {
    this.sparks.length = 0;
  }
}

export interface Puff {
  x: number; y: number; z: number;
  /** Drift up, m/s. */
  rise: number;
  /** Radius now and at the end, metres. */
  radius: number;
  endRadius: number;
  /** Seconds left and seconds it started with. */
  life: number;
  span: number;
  rgb: [number, number, number];
}

export class Puffs {
  puffs: Puff[] = [];
  private rand: () => number;

  /** max: cap. radius: [start, end] metres. life: seconds. rise: m/s. */
  constructor(
    readonly max: number,
    readonly radius: [number, number],
    readonly life: number,
    readonly rise: number,
    seed: number,
  ) {
    this.rand = prng(seed);
  }

  /** One puff at (x, y, z) of colour rgb (0..1). Jitter the position by up
   *  to a quarter of the start radius, the life by up to 20%, and rise by
   *  up to 30%, from the seeded rng. */
  spawn(x: number, y: number, z: number, rgb: [number, number, number]) {
    const start = this.radius[0], end = this.radius[1];
    const j = () => (this.rand() - 0.5) * 0.5 * start;
    const span = this.life * (1 + (this.rand() - 0.5) * 0.4);
    const rise = this.rise * (1 + (this.rand() - 0.5) * 0.6);
    this.puffs.push({
      x: x + j(), y: y + j(), z: z + j(),
      rise, radius: start, endRadius: end,
      life: span, span, rgb,
    });
    while (this.puffs.length > this.max) this.puffs.shift();
  }

  /** Ages each puff, moves it up by rise * dt, grows radius from start to
   *  endRadius along an ease-out curve of the age share
   *  (1 - (1 - k)^2, k = 1 - life / span). Removes spent puffs. */
  step(dt: number) {
    for (const p of this.puffs) {
      p.life -= dt;
      p.y += p.rise * dt;
      const k = Math.min(1, Math.max(0, 1 - p.life / p.span));
      const e = 1 - (1 - k) * (1 - k);
      p.radius = this.radius[0] + (this.radius[1] - this.radius[0]) * e;
    }
    this.puffs = this.puffs.filter((p) => p.life > 0);
  }

  /** Opacity of a puff now, 0..1: rises fast then fades,
   *  4k for k < 0.25, then (1 - k) / 0.75. k as above. */
  static alpha(p: Puff): number {
    const k = Math.min(1, Math.max(0, 1 - p.life / p.span));
    return k < 0.25 ? 4 * k : (1 - k) / 0.75;
  }

  clear() {
    this.puffs.length = 0;
  }
}
