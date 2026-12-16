// Helmet scene rig view: a flat steel anvil on a base, two guide posts with
// a crossbar, and the head inside the helmet. Units are voxels; the view
// lifts helmet and head by `lift` so the crown lands on the anvil's top.
// The fall itself is only drawn: the rule (src/sim/helmet.ts) starts at the
// touch, so on Run the helmet and head drop from `DROP` voxels up.
import * as THREE from "three";
import type { HelmetExperiment } from "../sim/helmet";

const steel = new THREE.MeshStandardMaterial({ color: "#8d949c", roughness: 0.4, metalness: 0.6 });
const dark = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });
const skin = new THREE.MeshStandardMaterial({ color: "#e0a23d", roughness: 0.6 });
const cutFace = new THREE.MeshStandardMaterial({ color: "#b67c22", roughness: 0.8, side: THREE.DoubleSide });

const DROP = 14;
const FALL_MS = 300;
const ANVIL = 5;

export interface HelmetRig {
  group: THREE.Group;
  /** How far the view lifts the helmet now, voxels (it changes as it falls). */
  lift(): number;
  /** Cell z above which voxels are left out when cut in half. */
  cutZ: number;
  update(cut: boolean): void;
  dispose(): void;
}

export function createHelmetRig(exp: HelmetExperiment, size: number): HelmetRig {
  const c = (size - 1) / 2;
  const r = exp.helmet.head[3];
  const startY = exp.helmet.head[1];
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    geos.push(geo);
    return m;
  };
  add(new THREE.BoxGeometry(size + 14, 1.5, size * 0.8), dark, c, 0.75, c);
  add(new THREE.CylinderGeometry(size * 0.3, size * 0.3, ANVIL - 1.5, 40), steel, c, 1.5 + (ANVIL - 1.5) / 2, c);
  const postH = ANVIL + DROP + size;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(1.5, postH, 1.5), dark, c + s * (size / 2 + 4), postH / 2, c);
  add(new THREE.BoxGeometry(size + 9.5, 1.5, 1.5), dark, c, postH, c);

  // The head: whole, or its back half with a flat face, when cut.
  const head = new THREE.Group();
  group.add(head);
  const whole = add(new THREE.SphereGeometry(r, 40, 28), skin, 0, 0, 0, head);
  const half = new THREE.Group();
  head.add(half);
  // Phi from pi to 2 pi is the z < 0 side.
  add(new THREE.SphereGeometry(r, 28, 28, Math.PI, Math.PI), skin, 0, 0, 0.5, half);
  add(new THREE.CircleGeometry(r, 40), cutFace, 0, 0, 0.5, half);

  let fallFrom = 0; // performance.now() when the fall began
  let above = DROP;
  return {
    group,
    lift: () => ANVIL + 0.5 + above,
    cutZ: c,
    update(cut) {
      const [x, y, z] = exp.helmet.head;
      if (!fallFrom && y < startY) fallFrom = performance.now();
      const t = fallFrom ? Math.min(1, (performance.now() - fallFrom) / FALL_MS) : 0;
      above = DROP * (1 - t * t);
      head.position.set(x, y + ANVIL + 0.5 + above, z);
      whole.visible = !cut;
      half.visible = cut;
    },
    dispose() { for (const g of geos) g.dispose(); },
  };
}
