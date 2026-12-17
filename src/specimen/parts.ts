// Shared machine parts: paints, rounded boxes, feet, bolts and a control box.
// Units are lattice units, like the machines. Sizes and paints live in
// data/machines.json. Paints are shared: a machine's dispose() never frees them.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import data from "../../data/machines.json";

export type PaintName = keyof typeof data.paints;

const paints = new Map<PaintName, THREE.MeshStandardMaterial>();

/** One shared material per paint name. */
export function paint(name: PaintName): THREE.MeshStandardMaterial {
  let m = paints.get(name);
  if (!m) {
    const p = data.paints[name] as { color: string; roughness: number; metalness: number; emissive?: string; emissiveIntensity?: number };
    m = new THREE.MeshStandardMaterial(p);
    paints.set(name, m);
  }
  return m;
}

const look = (mat: THREE.Material | PaintName) => (typeof mat === "string" ? paint(mat) : mat);

/** A box with rounded edges, exactly w x h x d. */
export function roundedGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const r = data.parts.cornerRadius * Math.min(w, h, d);
  return new RoundedBoxGeometry(w, h, d, 2, r);
}

export function roundedBox(w: number, h: number, d: number, mat: THREE.Material | PaintName): THREE.Mesh {
  return new THREE.Mesh(roundedGeometry(w, h, d), look(mat));
}

/** A base w x h x d centred on the group's origin. A tall enough base stands
 *  on four rubber feet that take its bottom part, so its outer size and top
 *  stay the same. */
export function footedBase(w: number, h: number, d: number, mat: THREE.Material | PaintName): THREE.Group {
  const f = data.parts.foot;
  const g = new THREE.Group();
  if (h < f.minBase) {
    g.add(roundedBox(w, h, d, mat));
    return g;
  }
  const fh = h * f.heightShare, s = Math.min(w, d) * f.size, inset = Math.min(w, d) * f.inset;
  const slab = roundedBox(w, h - fh, d, mat);
  slab.position.y = fh / 2;
  g.add(slab);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const foot = roundedBox(s, fh, s, "rubber");
    foot.position.set(sx * (w / 2 - inset - s / 2), -h / 2 + fh / 2, sz * (d / 2 - inset - s / 2));
    g.add(foot);
  }
  return g;
}

/** Four bolt heads at the corners of a w x h face, pointing out along +z
 *  from the group's origin (put the group on the face's centre). */
export function bolts(w: number, h: number): THREE.Group {
  const b = data.parts.bolt, side = Math.min(w, h);
  const r = side * b.radius, len = side * b.length;
  const g = new THREE.Group();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), paint("bolt"));
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(sx * (w / 2 - 2.5 * r), sy * (h / 2 - 2.5 * r), len / 2);
    g.add(bolt);
  }
  return g;
}

/** A small body-painted control box with a screen on its +z face, for a
 *  machine of the given size. Its base sits at the group's origin. */
export function controlBox(size: number): { group: THREE.Group; width: number; height: number; depth: number } {
  const c = data.parts.control;
  const width = size * c.width, height = size * c.height, depth = size * c.depth;
  const group = new THREE.Group();
  const body = roundedBox(width, height, depth, "body");
  body.position.y = height / 2;
  const screen = roundedBox(width * c.screenWidth, height * c.screenHeight, depth * 0.1, "screen");
  screen.position.set(0, height * 0.6, depth / 2);
  group.add(body, screen);
  return { group, width, height, depth };
}

/** Frees the geometries under a group; shared paints stay. */
export function disposeGeometries(group: THREE.Object3D): void {
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
}
