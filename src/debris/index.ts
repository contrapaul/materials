import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";

// P11: pieces cut free of a specimen become solid chunks in the room's
// physics, thrown with the motion they had (see src/sim/islands.ts).
//
// STUB (lead): draws each piece where it was released and never moves it.
// The debris role replaces the inside; keep the exported names and shapes.

export interface DebrisPiece {
  /** Each voxel's position when released, lattice units (one voxel = 1). */
  positions: [number, number, number][];
  /** Each voxel's colour, 0..1. */
  colours: [number, number, number][];
  /** True mass, kg. */
  mass: number;
  /** Speed at release, lattice units per second (already rescaled to the
   *  true mass), and spin, rad/s, both in the lattice's own axes. */
  velocity: [number, number, number];
  spin: [number, number, number];
}

/** A box in world metres: centre, full size, and turn about y. */
export interface WorldBox {
  centre: [number, number, number];
  size: [number, number, number];
  rotY: number;
}

export interface Debris {
  /** toWorld: lattice units to world metres (the rig view's voxels'
   *  world matrix, which includes the scale-model scale). */
  release(pieces: DebrisPiece[], toWorld: THREE.Matrix4): void;
  /** Once per render frame, after the physics step. */
  update(): void;
  /** Removes every piece. */
  clear(): void;
  /** clear() and remove everything this added to the world and scene. */
  dispose(): void;
}

/** benchTop: a fixed collider is added there while this exists, so pieces
 *  land on the bench even where the room's bench has no solid top. */
export function createDebris(_world: RAPIER.World, _rapier: typeof RAPIER, scene: THREE.Scene, _benchTop: WorldBox): Debris {
  const group = new THREE.Group();
  scene.add(group);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.65 });
  const meshes: THREE.InstancedMesh[] = [];
  const _m = new THREE.Matrix4();
  const _c = new THREE.Color();
  const clear = () => {
    for (const m of meshes) { group.remove(m); m.dispose(); }
    meshes.length = 0;
  };
  return {
    release(pieces, toWorld) {
      for (const p of pieces) {
        const mesh = new THREE.InstancedMesh(geo, mat, p.positions.length);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(toWorld);
        p.positions.forEach((q, i) => {
          mesh.setMatrixAt(i, _m.makeTranslation(q[0], q[1], q[2]));
          const c = p.colours[i]!;
          mesh.setColorAt(i, _c.setRGB(c[0], c[1], c[2]));
        });
        group.add(mesh);
        meshes.push(mesh);
      }
    },
    update() {},
    clear,
    dispose() {
      clear();
      scene.remove(group);
      geo.dispose();
      mat.dispose();
    },
  };
}
