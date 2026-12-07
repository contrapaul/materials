import * as THREE from "three";

// P11 projectile bench rig: a frame clamping the sheet, a launcher barrel
// above it, and the ball. Units are voxels (lattice units), like the other
// machines; the sheet lies flat (x and z), its top face at y = thickness - 0.5
// before the view lifts it by `lift`.
//
// STUB (lead): only the ball, drawn where the experiment says it is. The
// projectile role replaces the inside; keep the exported names and shapes.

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
  const group = new THREE.Group();
  const lift = Math.max(8, opts.size / 4);
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const mat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.8, roughness: 0.3 });
  const ball = new THREE.Mesh(geo, mat);
  group.add(ball);
  return {
    group,
    lift,
    update([x, y, z, r]) {
      ball.position.set(x, y + lift, z);
      ball.scale.setScalar(r);
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
