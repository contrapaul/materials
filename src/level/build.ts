import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { Rapier } from "../physics/world";
import type { BuiltFacility, Facility, FacilityLight } from "../core/types";
import { material, materialId } from "../voxel/materials";
import type { Mesher } from "../voxel/mesher";
import { MesherPool } from "../voxel/mesher-pool";
import { VoxelVolume } from "../voxel/chunk";
import { VolumeMesh } from "../voxel/volume-mesh";
import { boxGeometry, surfaceMaterial } from "../render/surfaces";
import { QUALITY } from "../render/quality";
import { spotLight } from "../render/spot";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { modelReady, modelTriangles, placeModel } from "../model/index";
import { createDoorView, type DoorView } from "../doors/index";

// Builds a Facility into meshes and colliders. Pure level data plus
// three.js and Rapier; nothing here touches the DOM.

const DEG = Math.PI / 180;

function quatFromRot(rot: [number, number, number] | undefined) {
  const r = rot ?? [0, 0, 0];
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, "XYZ"));
}

let rectAreaInit = false;

export function buildFacility(
  f: Facility,
  scene: THREE.Scene,
  rapier: Rapier,
  world: RAPIER.World,
  mesher?: Mesher,
): BuiltFacility {
  const group = new THREE.Group();
  const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());

  // Shell: fixed boxes, rotated about Y then the given rot.
  for (const b of f.shell) {
    const colour = material(materialId(b.material))?.color ?? 0x6f6788;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...b.size), surfaceMaterial(b.surface, colour));
    mesh.userData.entry = { kind: "shell", id: b.id };
    mesh.position.set(...b.pos);
    if (b.rotY) mesh.rotation.y = b.rotY * DEG;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    const q = mesh.quaternion;
    world.createCollider(
      rapier.ColliderDesc.cuboid(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2)
        .setTranslation(...b.pos)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      body,
    );
  }

  // Prims: box or cylinder, decor drawn only, solid gets a collider.
  for (const p of f.prims ?? []) {
    const colour = p.colour;
    const mesh = p.shape === "cylinder"
      ? new THREE.Mesh(new THREE.CylinderGeometry(p.size[0] / 2, p.size[0] / 2, p.size[1], 20), surfaceMaterial(p.surface, colour))
      : new THREE.Mesh(boxGeometry(p.size, p.surface), surfaceMaterial(p.surface, colour));
    mesh.userData.entry = { kind: "prim", id: p.id };
    mesh.position.set(...p.pos);
    if (p.rot) mesh.quaternion.copy(quatFromRot(p.rot));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    if (p.behaviour === "solid") {
      const q = mesh.quaternion;
      if (p.shape === "cylinder") {
        // Treat the cylinder as a convex capsule-ish lump: cuboid collider
        // is overkill, use a Rapier cylinder in its own frame.
        world.createCollider(
          rapier.ColliderDesc.cylinder(p.size[1] / 2, p.size[0] / 2)
            .setTranslation(...p.pos)
            .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
          body,
        );
      } else {
        world.createCollider(
          rapier.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2)
            .setTranslation(...p.pos)
            .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
          body,
        );
      }
    }
  }

  // Models (P9): drawn only once loaded (preloadModels in src/model/);
  // solid ones get a trimesh collider from their own triangles.
  for (const m of f.models ?? []) {
    const src = modelReady(m.file);
    if (!src) continue;
    const obj = placeModel(src, m);
    obj.traverse((o) => {
      o.userData.entry = { kind: "model", id: m.id };
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
    });
    group.add(obj);
    if (m.collide !== false) {
      const { vertices, indices } = modelTriangles(obj);
      if (indices.length >= 3) world.createCollider(rapier.ColliderDesc.trimesh(vertices, indices), body);
    }
  }

  // Voxel layer: fills into one volume, drawn by VolumeMesh and rebuilt
  // every frame via the mesh's update.
  let voxelMesh: VolumeMesh | null = null;
  const v = f.voxels;
  if (v && v.fills.length > 0) {
    const volume = new VoxelVolume(v.size);
    for (const fill of v.fills) {
      const m = materialId(fill.material);
      volume.fillBox(fill.min[0], fill.min[1], fill.min[2], fill.max[0], fill.max[1], fill.max[2], m);
    }
    const pool = mesher ?? new MesherPool();
    voxelMesh = new VolumeMesh(volume, pool, rapier, world, new THREE.Vector3(...v.origin));
    voxelMesh.group.userData.entry = { kind: "voxels", id: "voxels" };
    group.add(voxelMesh.group);
  }

  // Lights.
  const lightObjs: THREE.Object3D[] = [];
  if (v || f.lights?.some((l) => l.kind === "rect")) {
    if (!rectAreaInit) {
      RectAreaLightUniformsLib.init();
      rectAreaInit = true;
    }
  }
  const dirFromRot = (rot: [number, number, number] | undefined) => {
    const r = rot ?? [0, 0, 0];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, "XYZ"));
    return new THREE.Vector3(0, -1, 0).applyQuaternion(q);
  };
  for (const l of f.lights ?? []) {
    const obj = buildLight(l, dirFromRot(l.rot));
    group.add(obj);
    lightObjs.push(obj);
  }

  // Lighting: ambient and background, applied to the scene.
  if (f.lighting) {
    const amb = new THREE.AmbientLight(f.lighting.ambient, f.lighting.ambientIntensity);
    group.add(amb);
    lightObjs.push(amb);
    scene.background = new THREE.Color(f.lighting.background);
  }

  // Doors: drawn by src/doors/ (createDoorView), with a collider when it
  // requires items; otherwise nothing.
  const doors = new Map<string, { view: DoorView; collider: unknown }>();
  const opening = new Set<DoorView>();
  const doorViews: DoorView[] = [];
  for (const d of f.doors ?? []) {
    if (!d.requires || d.requires.length === 0) continue;
    const view = createDoorView(d);
    doorViews.push(view);
    view.object.traverse((o) => { o.userData.entry = { kind: "door", id: d.id }; });
    group.add(view.object);
    const collider = world.createCollider(
      rapier.ColliderDesc.cuboid(d.size[0] / 2, d.size[1] / 2, d.size[2] / 2).setTranslation(...d.pos),
      body,
    );
    doors.set(d.id, { view, collider });
  }

  scene.add(group);

  return {
    group,
    update(dt) {
      const moving = opening.size > 0 || (voxelMesh?.busy ?? false);
      if (voxelMesh) voxelMesh.update();
      for (const v of opening) if (!v.update(dt)) opening.delete(v);
      return moving;
    },
    openDoor(id) {
      const d = doors.get(id);
      if (!d) return;
      doors.delete(id);
      d.view.open();
      opening.add(d.view);
      world.removeCollider(d.collider as Parameters<typeof world.removeCollider>[0], true);
    },
    dispose() {
      scene.remove(group);
      for (const v of doorViews) v.dispose();
      if (voxelMesh) {
        voxelMesh.dispose();
        world.removeRigidBody(voxelMesh.body);
      }
      for (const o of lightObjs) scene.remove(o);
      world.removeRigidBody(body);
    },
  };
}

function buildLight(l: FacilityLight, dir: THREE.Vector3): THREE.Object3D {
  if (l.kind === "rect") {
    const rect = new THREE.RectAreaLight(l.colour, l.intensity, l.rectSize?.[0] ?? 2, l.rectSize?.[1] ?? 1);
    rect.position.set(...l.pos);
    rect.lookAt(l.pos[0] + dir.x * 5, l.pos[1] + dir.y * 5, l.pos[2] + dir.z * 5);
    return rect;
  }
  if (l.kind === "spot") {
    const spot = spotLight({ ...l, angle: l.angle ?? 0.5, penumbra: l.penumbra ?? 0.4 }, (l.castShadow ?? false) && QUALITY.preset.roomShadows);
    spot.position.set(...l.pos);
    spot.target.position.set(l.pos[0] + dir.x * 5, l.pos[1] + dir.y * 5, l.pos[2] + dir.z * 5);
    const holder = new THREE.Group();
    holder.add(spot);
    holder.add(spot.target);
    return holder;
  }
  const pt = new THREE.PointLight(l.colour, l.intensity, l.range, 1.6);
  pt.position.set(...l.pos);
  pt.castShadow = (l.castShadow ?? false) && QUALITY.preset.roomShadows;
  return pt;
}
