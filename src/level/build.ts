import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { Rapier } from "../physics/world";
import type { BuiltFacility, Facility } from "../core/types";
import { material, materialId } from "../voxel/materials";
import { surfaceMaterial } from "../render/surfaces";

// P1 skeleton stub, owned by the room role: shell boxes only, as plain
// meshes with fixed cuboid colliders. Prims, voxels, lights and doors are
// the room role's task.

export function buildFacility(
  f: Facility,
  scene: THREE.Scene,
  rapier: Rapier,
  world: RAPIER.World,
): BuiltFacility {
  const group = new THREE.Group();
  const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  for (const b of f.shell) {
    const colour = material(materialId(b.material))!.color;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...b.size),
      surfaceMaterial(undefined, colour),
    );
    mesh.position.set(...b.pos);
    mesh.receiveShadow = true;
    group.add(mesh);
    world.createCollider(
      rapier.ColliderDesc.cuboid(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2).setTranslation(...b.pos),
      body,
    );
  }
  scene.add(group);
  return {
    group,
    update() {},
    dispose() {
      scene.remove(group);
      world.removeRigidBody(body);
    },
  };
}
