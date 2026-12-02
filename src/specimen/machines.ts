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
