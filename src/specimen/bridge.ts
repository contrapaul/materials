// Bridge scene rig view: two banks standing on the bench with the gap
// between them, and the cart rolled across, placed each frame from the
// rule's state (src/sim/bridge.ts). Units are voxels; the view lifts the
// bridge by `lift` so it spans the gap at the banks' tops.
import * as THREE from "three";
import bridges from "../../data/bridges.json";
import type { BridgeExperiment } from "../sim/bridge";

const earth = new THREE.MeshStandardMaterial({ color: "#8b7d6b", roughness: 0.95 });
const stone = new THREE.MeshStandardMaterial({ color: "#a39f97", roughness: 0.85 });
const body = new THREE.MeshStandardMaterial({ color: "#e0a23d", roughness: 0.6 });
const tyre = new THREE.MeshStandardMaterial({ color: "#26292d", roughness: 0.9 });
const weightMat = new THREE.MeshStandardMaterial({ color: "#5c636b", roughness: 0.5, metalness: 0.5 });

/** Tallest the cart's weights are drawn, voxels. */
const MAX_STACK = 24;

export interface BridgeRig {
  group: THREE.Group;
  /** How far the view lifts the bridge, voxels: the banks' height. */
  lift: number;
  update(): void;
  dispose(): void;
}

export function createBridgeRig(exp: BridgeExperiment): BridgeRig {
  const b = exp.bridge;
  const { bank, width } = bridges;
  const nx = exp.lattice.cell.reduce((m, v, i) => (i % 3 === 0 ? Math.max(m, v + 1) : m), 0);
  const group = new THREE.Group();
  const meshes: THREE.Mesh[] = [];
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    meshes.push(m);
    return m;
  };
  const lift = Math.round(nx * 0.3);
  const zc = (width - 1) / 2;
  const reach = 10; // voxels of bank beyond the bridge's ends
  // The banks: earth under the held ends, a stone facing on the gap side.
  for (const side of [-1, 1]) {
    const inner = side < 0 ? bank - 0.5 : nx - bank - 0.5;
    const outer = side < 0 ? -0.5 - reach : nx - 0.5 + reach;
    const w = Math.abs(inner - outer);
    box(w, lift, width + 6, earth, (inner + outer) / 2, lift / 2, zc);
    box(1.2, lift, width + 6.4, stone, inner - side * 0.6, lift / 2, zc);
  }

  // The cart: a body on four wheels, its weights on top, sized to the load.
  const cart = new THREE.Group();
  group.add(cart);
  const [fx, fz] = bridges.cart.footprint;
  const wheelR = 1.2;
  const bodyL = fx + 2, bodyW = Math.min(fz + 1, width - 4.4);
  box(bodyL, 1.6, bodyW, body, 0, wheelR + 1.1, 0, cart);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.8, 16), tyre);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(sx * (bodyL / 2 - wheelR), wheelR, sz * (bodyW / 2 - 0.3));
    cart.add(wheel);
    meshes.push(wheel);
  }
  // Weights: a stack whose height grows with the cube root of the load, up
  // to MAX_STACK (a rising load can reach tonnes).
  const weights = box(bodyL - 1.2, 1, bodyW - 1.2, weightMat, 0, 0, 0, cart);

  function update() {
    const [x, y, z, r] = b.cart;
    // The cart's state is its old wheel centre: the deck's top face is r below.
    cart.position.set(x, y - r + lift + 0.5, z);
    const stack = Math.min(MAX_STACK, Math.max(0.6, 1.4 * Math.cbrt(b.load)));
    weights.scale.y = stack;
    weights.position.y = wheelR + 1.9 + stack / 2;
  }
  update();

  return {
    group,
    // Voxel centres sit half a voxel above the bottom face.
    lift: lift + 0.5,
    update,
    dispose() {
      for (const m of meshes) m.geometry.dispose();
    },
  };
}
