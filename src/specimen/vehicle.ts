// Vehicle scene rig view: a floor plate, the wall, and the car's wheels and
// driver. The rule (src/sim/vehicle.ts) stands the car on its nose, so the
// voxels are drawn turned a quarter about z: the lattice's x is up and its y
// runs back from the wall. The drive up is only drawn: the rule starts at
// the touch, so on Run the car comes from `RUN_UP` voxels back.
import * as THREE from "three";
import { STATE_STRIDE, type Lattice } from "../sim/lattice";
import { VEHICLE, type VehicleExperiment } from "../sim/vehicle";

const concrete = new THREE.MeshStandardMaterial({ color: "#b9b5ab", roughness: 0.9 });
const plate = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });
const stripe = new THREE.MeshStandardMaterial({ color: "#f2b632", roughness: 0.7 });
const tyre = new THREE.MeshStandardMaterial({ color: "#1d1f22", roughness: 0.9 });
const hub = new THREE.MeshStandardMaterial({ color: "#c9ced4", roughness: 0.4, metalness: 0.5 });
const dummy = new THREE.MeshStandardMaterial({ color: "#e0a23d", roughness: 0.6 });

const RUN_UP = 16;
const RUN_UP_MS = 350;
const WALL = 5;

export interface VehicleRig {
  group: THREE.Group;
  /** Places the turned voxel mesh; it moves as the car drives up. */
  place(mesh: THREE.Object3D): void;
  /** Cell z above which voxels are left out when cut in half. */
  cutZ: number;
  update(): void;
  dispose(): void;
}

export function createVehicleRig(exp: VehicleExperiment): VehicleRig {
  const L: Lattice = exp.lattice;
  const s = exp.vehicle;
  const [height, length, width] = s.size;
  const per = 1 / L.h; // voxels per metre
  const r = VEHICLE.wheel.radius * per, tread = VEHICLE.wheel.width * per;
  // The view centres the lattice's own x and z; the rig is longer, so it
  // puts the wall where wall, car and run-up together are centred.
  const total = length + RUN_UP + WALL;
  const wallX = (height - 1) / 2 + total / 2 - WALL;
  const lift = 1 + r; // the car's underside is level with the axles
  const cz = (width - 1) / 2;

  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    geos.push(geo);
    return m;
  };
  add(new THREE.BoxGeometry(total + 2, 1, width + 14), plate, wallX + WALL - total / 2, 0.5, cz);
  add(new THREE.BoxGeometry(WALL, height + lift + 2, width + 10), concrete, wallX + WALL / 2, 1 + (height + lift + 2) / 2, cz);
  add(new THREE.BoxGeometry(WALL + 0.2, 1.6, width + 10.2), stripe, wallX + WALL / 2, height + lift + 1, cz);

  // Each wheel rides on the body voxel nearest its axle.
  const wheelGeo = new THREE.CylinderGeometry(r, r, tread, 24).rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(r * 0.5, r * 0.5, tread + 0.4, 16).rotateX(Math.PI / 2);
  geos.push(wheelGeo, hubGeo);
  const wheels: { mesh: THREE.Group; node: number; axle: number; off: number }[] = [];
  for (const axleM of VEHICLE.wheel.axles)
    for (const side of [0, 1]) {
      const axle = axleM * per, z = side ? width - 1 : 0;
      let node = 0, best = Infinity;
      for (let i = 0; i < L.n; i++) {
        const d = Math.hypot(L.cell[i * 3]!, L.cell[i * 3 + 1]! - axle, L.cell[i * 3 + 2]! - z);
        if (d < best) { best = d; node = i; }
      }
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(wheelGeo, tyre), new THREE.Mesh(hubGeo, hub));
      mesh.position.z = side ? width - 0.5 + tread / 2 : -0.5 - tread / 2;
      group.add(mesh);
      wheels.push({ mesh, node, axle, off: axle - L.cell[node * 3 + 1]! });
    }

  // The driver: a crash dummy strapped to the cabin, so it moves with the tail.
  const driver = new THREE.Group();
  group.add(driver);
  const seat = s.bulkhead + (length - s.bulkhead) * 0.58;
  add(new THREE.SphereGeometry(0.12 * per, 20, 14), dummy, 0, 0.98 * per, 0, driver);
  add(new THREE.CapsuleGeometry(0.14 * per, 0.32 * per, 4, 12), dummy, 0, 0.58 * per, 0, driver);
  add(new THREE.BoxGeometry(0.55 * per, 0.16 * per, 0.36 * per), dummy, 0.2 * per, 0.3 * per, 0, driver);

  let from = 0; // performance.now() when the drive up began
  let back = RUN_UP;
  return {
    group,
    cutZ: cz,
    place(mesh) {
      mesh.rotation.z = Math.PI / 2;
      mesh.position.set(wallX - 0.5 - back, lift + 0.5, 0);
    },
    update() {
      if (!from && s.travel > 0) from = performance.now();
      const t = from ? Math.min(1, (performance.now() - from) / RUN_UP_MS) : 0;
      back = RUN_UP * (1 - t);
      for (const w of wheels) {
        const y = Math.max(r, L.state[w.node * STATE_STRIDE + 1]! + w.off);
        w.mesh.position.x = wallX - y - back;
        w.mesh.position.y = 1 + r;
        w.mesh.rotation.z = (y + back) / r;
      }
      driver.position.set(wallX - Math.max(0.2 * per, seat - s.travel) - back, lift, cz);
    },
    dispose() { for (const g of geos) g.dispose(); },
  };
}
