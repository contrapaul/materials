import * as THREE from "three";
import type { FacilityDoor } from "../core/types";
import { surfaceMaterial } from "../render/surfaces";

// How a locked door looks and opens (P9, doors role). Stub from the lead:
// a dark box that vanishes on open, as before P9. The room builder owns
// the collider and removes it on open; this owns only the drawing.

export interface DoorView {
  object: THREE.Object3D;
  /** Start opening. */
  open(): void;
  /** Per frame. Returns false once there is nothing left to animate. */
  update(dt: number): boolean;
  dispose(): void;
}

export function createDoorView(d: FacilityDoor): DoorView {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...d.size), surfaceMaterial(undefined, 0x2a2f38));
  mesh.position.set(...d.pos);
  mesh.castShadow = mesh.receiveShadow = true;
  return {
    object: mesh,
    open() { mesh.visible = false; },
    update() { return false; },
    dispose() { mesh.geometry.dispose(); },
  };
}
