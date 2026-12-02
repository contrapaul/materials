import * as THREE from "three";
import type { RigView } from "../core/types";
import type { Experiment } from "../sim/experiments";
import { materialById } from "../sim/materials";

// P1 skeleton stub, owned by the specimen role: one instanced cube per
// lattice node, no machine, no damage colours.

const _m = new THREE.Matrix4();

export function createRigView(exp: Experiment): RigView {
  const L = exp.lattice;
  const group = new THREE.Group();
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: materialById(L.nodeU[0]!).color });
  const mesh = new THREE.InstancedMesh(cube, mat, L.n);
  group.add(mesh);
  // The lattice is in voxel units of L.h metres; draw at real size.
  mesh.scale.setScalar(L.h);
  function update(exaggeration: number) {
    for (let i = 0; i < L.n; i++) {
      const b = i * 8;
      const rx = L.cell[i * 3]!, ry = L.cell[i * 3 + 1]!, rz = L.cell[i * 3 + 2]!;
      const s = L.state;
      _m.makeTranslation(
        rx + (s[b]! - rx) * exaggeration,
        ry + (s[b + 1]! - ry) * exaggeration,
        rz + (s[b + 2]! - rz) * exaggeration,
      );
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  update(1);
  return { group, update, dispose: () => { cube.dispose(); mat.dispose(); } };
}
