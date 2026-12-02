// Machines built from three.js primitives. Plain materials; the look role owns surfaces.
import * as THREE from "three";

const steel = new THREE.MeshStandardMaterial({ color: "#5c636b", roughness: 0.6, metalness: 0.4 });
const dark = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

/** Tensile frame: base, two columns, a crosshead that follows the mean y of the top group, two grips. */
export function createTensileMachine(height: number, width: number): {
  group: THREE.Group;
  crosshead: THREE.Mesh;
  topGrip: THREE.Mesh;
  bottomGrip: THREE.Mesh;
  dispose(): void;
} {
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(width * 1.6, 0.02, width * 1.4, dark), 0, 0.01, 0); // base
  add(box(0.02, height, 0.02, steel), -width * 0.75, height / 2, 0);
  add(box(0.02, height, 0.02, steel), width * 0.75, height / 2, 0);
  const crosshead = box(width * 1.6, 0.025, width * 0.8, steel);
  const topGrip = box(width * 0.8, 0.03, width * 0.8, dark);
  const bottomGrip = box(width * 0.8, 0.03, width * 0.8, dark);
  add(crosshead, 0, height, 0);
  add(topGrip, 0, height - 0.03, 0);
  add(bottomGrip, 0, 0.05, 0);
  return {
    group, crosshead, topGrip, bottomGrip,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Press: two columns, a top beam, and a platen that sits on the top-most node. */
export function createPressMachine(height: number, width: number): {
  group: THREE.Group;
  platen: THREE.Mesh;
  dispose(): void;
} {
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(width * 1.6, 0.02, width * 1.4, dark), 0, 0.01, 0); // base
  add(box(0.02, height, 0.02, steel), -width * 0.75, height / 2, 0);
  add(box(0.02, height, 0.02, steel), width * 0.75, height / 2, 0);
  add(box(width * 1.6, 0.03, width * 0.9, steel), 0, height, 0); // beam
  const platen = box(width * 0.85, 0.025, width * 0.85, dark);
  add(platen, 0, height - 0.05, 0);
  return {
    group, platen,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Impact: a Charpy-style frame. Base, two anvils under the support lines,
 *  and a pendulum arm with a hammer head, pivoted above the bar. The arm
 *  swings about a pivot above the bar so the striking edge meets the
 *  mean y of the group 2 nodes; the solver does not swing it. */
export function createImpactMachine(opts: {
  length: number;   // bar length in lattice units (x extent)
  depth: number;    // bar depth in lattice units (z extent)
  height: number;   // bar height in lattice units (y extent)
  supportXs: number[]; // lattice x positions of the two support lines
  pivotX: number;
  pivotY: number;
  armLength: number;
}): {
  group: THREE.Group;
  arm: THREE.Group;
  dispose(): void;
} {
  const { length, depth, supportXs, pivotX, pivotY, armLength } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cz = (depth - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(length * 1.25, 0.5, depth * 1.6, dark), length / 2, -0.85, cz); // base
  for (const x of supportXs) {
    add(box(1.6, 0.7, depth * 1.3, steel), x, -0.35, cz); // anvil
  }
  add(box(0.5, pivotY, 0.5, steel), pivotX, pivotY / 2 - 0.6, cz); // post
  add(box(0.5, 0.5, depth * 1.5, steel), pivotX, pivotY, cz); // cross pin
  const arm = new THREE.Group();
  arm.position.set(pivotX, pivotY, cz);
  const armMesh = box(0.35, armLength, 0.35, steel);
  armMesh.position.set(0, -armLength / 2, 0);
  const head = box(1.5, 1.1, depth * 1.05, dark);
  head.position.set(0, -armLength, 0);
  const edge = box(1.7, 0.25, depth * 1.2, steel);
  edge.position.set(0, -armLength - 0.55, 0);
  arm.add(armMesh, head, edge);
  pieces.push(armMesh, head, edge);
  group.add(arm);
  return {
    group, arm,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Hardness: a small frame with a four-sided pointed indenter whose tip
 *  follows the mean y of the group 2 nodes, and a clamp plate at the bottom. */
export function createHardnessMachine(opts: {
  size: number;   // block edge in lattice units (x and z)
  height: number; // block height in lattice units (y extent)
}): {
  group: THREE.Group;
  indenter: THREE.Mesh;
  indenterH: number;
  dispose(): void;
} {
  const { size, height } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cz = (size - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(size * 1.5, 0.4, size * 1.5, dark), size / 2, -0.5, cz); // base
  add(box(size * 1.5, 0.2, size * 1.5, steel), size / 2, -0.05, cz); // clamp plate
  add(box(0.4, height * 1.5, 0.4, steel), size * 0.5, height * 0.75, -0.7 + 0); // pillar (at back, z=0)
  add(box(size * 0.9, 0.35, 0.5, steel), size / 2, height * 1.45, 0); // top arm
  const indenterH = 1.4;
  const geo = new THREE.ConeGeometry(0.55, indenterH, 4);
  const indenter = new THREE.Mesh(geo, steel);
  indenter.rotation.x = Math.PI; // tip down
  group.add(indenter);
  pieces.push(indenter as THREE.Mesh);
  return {
    group, indenter, indenterH,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Scale: a flat pan on a pedestal with a box for a display. */
export function createScaleMachine(opts: {
  size: number; // cube edge in lattice units
}): { group: THREE.Group; dispose(): void } {
  const { size } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cz = (size - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(size * 0.7, 0.9, size * 0.7, dark), size / 2, -0.95, cz); // pedestal
  add(box(size * 1.35, 0.22, size * 1.35, steel), size / 2, -0.22, cz); // pan
  const screen = box(size * 0.7, 0.5, 0.12, dark);
  add(screen, size / 2, 1.5, -0.55); // display housing
  add(box(size * 0.55, 0.32, 0.05, new THREE.MeshStandardMaterial({ color: "#9fe8a0", emissive: "#3d7a3d", emissiveIntensity: 0.6 })), size / 2, 1.5, -0.48); // screen
  return {
    group,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}
