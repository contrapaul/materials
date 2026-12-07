import * as THREE from "three";

// P11 projectile bench rig: a frame clamping the sheet on four sides, a
// launcher barrel facing it, and the ball. Units are voxels (lattice units),
// like the other machines; the sheet lies flat (x and z), its top face at
// y = thickness - 0.5 before the view lifts it by `lift`.
//
// The ball is drawn arriving at its real speed: while the solver has not yet
// taken up the play (the ball is still above the sheet's top face), the rig
// plays an eased flight down from the barrel mouth over about 0.3 s; once the
// solver starts moving the ball (travel past the half-voxel clearance) the
// rig follows ProjectileState.ball directly. The flight speed is an eased
// ramp over a fixed 0.3 s (the rig only receives the ball's position, not
// the chosen m/s, so it cannot time the flight to the real speed).

const steel = new THREE.MeshStandardMaterial({ color: "#5c636b", roughness: 0.6, metalness: 0.4 });
const dark = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });
const ballMat = new THREE.MeshStandardMaterial({ color: "#b8bcc2", metalness: 0.85, roughness: 0.3 });

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

const FLIGHT_MS = 300; // eased flight time for the approach shot

export interface LauncherRig {
  group: THREE.Group;
  /** How far the view lifts the sheet off the bench, voxels, so the plug
   *  has room to fall out underneath. */
  lift: number;
  /** ball: [x, y, z, radius] in lattice units, from ProjectileState.ball. */
  update(ball: [number, number, number, number]): void;
  dispose(): void;
}

export function createLauncherRig(opts: { size: number; thickness: number }): LauncherRig {
  const n = opts.size;
  const ny = opts.thickness;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const lift = Math.max(8, n / 4);
  const c = (n - 1) / 2;
  const cz = c;
  const top = ny - 0.5; // sheet top face before lift
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y + lift, z);
    group.add(m);
    pieces.push(m);
  };

  // Base table the frame stands on (spans the sheet, below it under `lift`).
  add(box(n + 2.4, 0.3, n + 2.4, dark), c, -lift + 0.15, cz);
  // Four corner posts from the base up to the clamp level.
  const clampY = top + 0.35; // clamp bars sit just above the sheet's top face
  const postH = clampY + lift - 0.3;
  for (const [px, pz] of [[-1.2, -1.2], [n - 1 + 1.2, -1.2], [-1.2, n - 1 + 1.2], [n - 1 + 1.2, n - 1 + 1.2]] as const) {
    add(box(0.5, postH, 0.5, steel), px, -lift + 0.3 + postH / 2, pz);
  }
  // Clamp frame: four bars pressing the sheet's four edges (group 1 nodes).
  const barT = 0.5;
  add(box(n + 1.6, barT, barT, steel), c, clampY, -barT / 2 + 0.2);
  add(box(n + 1.6, barT, barT, steel), c, clampY, n - 1 + barT / 2 - 0.2);
  add(box(barT, barT, n + 1.6, steel), -barT / 2 + 0.2, clampY, cz);
  add(box(barT, barT, n + 1.6, steel), n - 1 + barT / 2 - 0.2, clampY, cz);

  // Launcher barrel above the centre, muzzle pointing down at the sheet.
  const gap = 1.0; // clearance between muzzle and the ball's start
  const barrelLen = Math.max(6, n * 0.4);
  // Barrel and muzzle are built at unit radius and scaled/repositioned per
  // frame in update() from the live ball radius.
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, barrelLen, 20), steel);
  group.add(barrel);
  pieces.push(barrel);
  // A muzzle ring at the barrel's lower end.
  const muzzle = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 8, 20), dark);
  muzzle.rotation.x = Math.PI / 2;
  group.add(muzzle);
  pieces.push(muzzle);
  // A sight bracket joining the barrel to two posts (purely cosmetic).
  add(box(1.2, 0.4, n + 1.6, steel), c, clampY + barrelLen * 0.6, cz);

  // The ball.
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const ball = new THREE.Mesh(geo, ballMat);
  group.add(ball);
  pieces.push(ball);

  // Flight animation state. The solver keeps the ball half a voxel clear of
  // the top face until it starts (startY = top + r + 0.5). We time the eased
  // flight from the first frame the ball descends below that.
  let started = false;
  let t0 = 0;

  function update([x, y, z, r]: [number, number, number, number]) {
    const startY = top + r + 0.5;
    const contactY = top - 0.5 + r; // ball centre when its tip touches
    const muzzleY = startY + gap + barrelLen / 2; // centre at barrel mouth
    const travel = startY - y;
    let vy: number;
    if (travel <= 0) {
      // Loaded in the barrel, waiting for Run.
      started = false;
      vy = muzzleY;
    } else if (travel < 0.5) {
      // Approach: eased flight (accelerating) from the muzzle to contact.
      if (!started) { started = true; t0 = performance.now(); }
      const p = Math.min(1, (performance.now() - t0) / FLIGHT_MS);
      const e = p * p; // ease-in: slow start, fast arrival
      vy = muzzleY + (contactY - muzzleY) * e;
    } else {
      // Contact: follow the solver.
      vy = y;
    }
    ball.position.set(x, vy + lift, z);
    ball.scale.setScalar(r);
    // Place the barrel so its muzzle sits `gap` above the ball's start.
    barrel.position.set(c, muzzleY - barrelLen / 2 + lift, cz);
    barrel.scale.set(r * 1.15, 1, r * 1.15);
    muzzle.position.set(c, muzzleY - barrelLen + lift, cz);
    muzzle.scale.setScalar(r * 1.15);
  }

  return {
    group,
    lift,
    update,
    dispose() {
      for (const p of pieces) p.geometry.dispose();
    },
  };
}
