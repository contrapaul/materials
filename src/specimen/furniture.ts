// Furniture scene rig view: a floor with stops for the feet, and the sitter,
// a crash dummy that grows with the load. Units are voxels. The dummy rides
// on the seat and leans as the rule says (src/sim/furniture.ts).
import * as THREE from "three";
import { FURNITURE, type FurnitureExperiment } from "../sim/furniture";

const floorMat = new THREE.MeshStandardMaterial({ color: "#8d949c", roughness: 0.8 });
const dummy = new THREE.MeshStandardMaterial({ color: "#e0a23d", roughness: 0.6 });

export interface FurnitureRig {
  group: THREE.Group;
  /** How far the view lifts the chair, voxels. */
  lift: number;
  update(): void;
  dispose(): void;
}

export function createFurnitureRig(exp: FurnitureExperiment): FurnitureRig {
  const s = exp.furniture;
  const { size, h, sitter } = FURNITURE;
  const m = 1 / h; // voxels per metre
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    geos.push(geo);
    return mesh;
  };
  const cx = (size.width - 1) / 2, cz = (size.depth - 1) / 2;
  add(new THREE.BoxGeometry(size.width + 10, 1, size.depth + 10), floorMat, cx, 0.5, cz, group);

  // Life size, from the hips up: a body, a head and two arms. The thighs run
  // forward along the seat and the shins down from the knees.
  const person = new THREE.Group();
  group.add(person);
  const trunk = new THREE.Group();
  person.add(trunk);
  const R = 0.13 * m, body = 0.34 * m;
  add(new THREE.CapsuleGeometry(R, body, 6, 16), dummy, 0, R + body / 2, 0, trunk);
  add(new THREE.SphereGeometry(0.11 * m, 20, 14), dummy, 0, 2 * R + body + 0.11 * m, 0, trunk);
  const shins: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const arm = add(new THREE.CapsuleGeometry(0.04 * m, 0.4 * m, 4, 10), dummy, side * 0.17 * m, 0.36 * m, 0.06 * m, trunk);
    arm.rotation.x = -0.35;
    const thigh = add(new THREE.CapsuleGeometry(0.065 * m, 0.34 * m, 4, 12), dummy, side * 0.08 * m, 0.065 * m, 0.2 * m, person);
    thigh.rotation.x = Math.PI / 2;
    shins.push(add(new THREE.CapsuleGeometry(0.05 * m, 0.3 * m, 4, 12), dummy, side * 0.08 * m, 0, 0.4 * m, person));
  }

  const lift = 1.5;
  let tumble = 0;
  return {
    group,
    lift,
    update() {
      const k = Math.min(sitter.most, Math.cbrt(Math.max(1, s.load) / sitter.person));
      const [back, side] = s.lean.map((d) => (d * Math.PI) / 180) as [number, number];
      // Back against the chair's back: the hips come forward as it leans.
      const hips = 2 + (R + Math.sin(back) * (2 * R + body)) * k;
      person.scale.setScalar(k);
      // Broken: the sitter goes over backwards and lands with its legs up.
      const broken = s.result === "collapsed";
      tumble = broken ? Math.min(Math.PI / 2, tumble + 0.05) : 0;
      const y = Math.max(s.seat[1], R * k * Math.sin(tumble) - 0.5);
      // It slides off the front too: a rubber chair sags without breaking.
      const slide = size.depth * 1.3 * Math.sin(tumble);
      person.position.set(s.seat[0], y + lift, (s.design.back ? s.seat[2] - cz + hips : s.seat[2]) + slide);
      trunk.rotation.x = -back;
      person.rotation.set(-tumble, 0, -side);
      // A giant's feet still stop at the floor.
      const shin = broken ? 0.4 * m : Math.min(0.4 * m, (s.seat[1] + 0.5) / k);
      for (const leg of shins) {
        leg.scale.y = shin / (0.4 * m);
        leg.position.y = 0.065 * m - shin / 2;
      }
    },
    dispose() { for (const g of geos) g.dispose(); },
  };
}
