import * as THREE from "three";
import type { FacilityDoor } from "../core/types";
import { surfaceMaterial } from "../render/surfaces";

// How a locked door looks and opens (P9, doors role). A dark panel with a
// thin frame, a handle and a lock light (red while locked, green when
// open). open() slides the panel sideways into the wall over about 0.8 s
// (ease out), or swings it on a hinge when the thin direction is narrower
// than 0.3 m. update(dt) returns false once the door is finished.

export interface DoorView {
  object: THREE.Object3D;
  /** Start opening. */
  open(): void;
  /** Per frame. Returns false once there is nothing left to animate. */
  update(dt: number): boolean;
  dispose(): void;
}

const OPEN_SECONDS = 0.8;

export function createDoorView(d: FacilityDoor): DoorView {
  const w = Math.max(d.size[0], d.size[2]);
  const t = Math.min(d.size[0], d.size[2]);
  const h = d.size[1];
  const alongZ = d.size[2] > d.size[0];
  const swing = t < 0.3;

  const group = new THREE.Group();
  group.position.set(d.pos[0], d.pos[1], d.pos[2]);
  // Local x is the wall (width) direction, local z the thin direction.
  if (alongZ) group.rotation.y = -Math.PI / 2;

  const frameMat = surfaceMaterial(undefined, 0x4a505c);
  const handleMat = surfaceMaterial(undefined, 0xc9c36a);

  // Frame: side rails, top and bottom.
  const railGeo = new THREE.BoxGeometry(0.08, h, t);
  const left = new THREE.Mesh(railGeo, frameMat);
  left.position.set(-(w / 2 - 0.04), 0, 0);
  const right = new THREE.Mesh(railGeo, frameMat);
  right.position.set(w / 2 - 0.04, 0, 0);
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, t), frameMat);
  top.position.set(0, h / 2 - 0.04, 0);
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, t), frameMat);
  bottom.position.set(0, -h / 2 + 0.03, 0);
  group.add(left, right, top, bottom);

  // Panel: a child of a pivot so it can swing on a hinge.
  const panelW = w - 0.18;
  const panelH = h - 0.22;
  const panelGeo = new THREE.BoxGeometry(panelW, panelH, t * 0.6);
  const panelMat = surfaceMaterial(undefined, 0x343a45);
  const pivot = new THREE.Group();
  pivot.userData.doorPivot = true;
  const panel = new THREE.Mesh(panelGeo, panelMat);
  panel.castShadow = panel.receiveShadow = true;
  // Hinge at the left edge for swings; for slides the pivot stays centred.
  pivot.position.set(swing ? -w / 2 + 0.09 : 0, 0, 0);
  panel.position.set(swing ? panelW / 2 : 0, 0, 0);
  pivot.add(panel);
  group.add(pivot);

  // Handle, near the free edge, sticking out the front a little.
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.05), handleMat);
  handle.position.set(panelW / 2 - 0.18, 0, t * 0.3 + 0.03);
  panel.add(handle);

  // Lock light: small emissive box on the top frame, red while locked.
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0x301010, emissive: 0xff3b30, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const lightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.04), lightMat);
  lightMesh.position.set(0, h / 2 - 0.04, t / 2 - 0.03);
  group.add(lightMesh);

  let state: "locked" | "opening" | "open" = "locked";
  let elapsed = 0;

  return {
    object: group,
    open() {
      if (state !== "locked") return;
      state = "opening";
      elapsed = 0;
      lightMat.emissive.setHex(0x2bd46b);
    },
    update(dt: number) {
      if (state !== "opening") return false;
      elapsed += dt;
      const p = Math.min(elapsed / OPEN_SECONDS, 1);
      const e = 1 - (1 - p) * (1 - p); // ease out
      if (swing) {
        pivot.rotation.y = e * (Math.PI / 2);
      } else {
        panel.position.x = e * (w + 0.05);
      }
      if (p >= 1) {
        state = "open";
        return false;
      }
      return true;
    },
    dispose() {
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
      lightMat.dispose();
    },
  };
}
