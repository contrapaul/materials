import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { Finish } from "../sim/materials";
import { GROUP_DEBRIS, GROUP_WORLD, groups } from "../physics/world";
import { Grains } from "./grains";
import { grainColour, pieceDensity, pieceFrame, pieceParts, planRelease, voxelOffsets, worldPoint, type DebrisPiece, type Part, type Quat, type Vec3 } from "./pieces";
import { DEBRIS } from "./tuning";
import { createVoxels } from "../render/voxels";
import { createEffectsView } from "./effects-view";

// P11: pieces cut free of a specimen become solid chunks in the room's
// physics, thrown with the motion they had (see src/sim/islands.ts).
//
// Each piece is one dynamic body carrying its own boxes, drawn by one
// instanced mesh that follows the bodies. Pieces over the caps become dust
// grains (see grains.ts). A body that has been asleep for DEBRIS.settleMs is
// frozen kinematic, so a settled heap costs the solver nothing.

export type { DebrisPiece } from "./pieces";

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
  /** Chips off crack faces: grains thrown from each point (lattice units),
   *  like the hardness bench's dust. */
  chip(points: Vec3[], colours: [number, number, number][], toWorld: THREE.Matrix4): void;
  /** Once per render frame, after the physics step. */
  update(): void;
  /** Removes every piece. */
  clear(): void;
  /** clear() and remove everything this added to the world and scene. */
  dispose(): void;
}

/** Debris pieces touch the world and each other, and nothing else: a live
 *  Foamer's capsule and darts filter the world group only, so they still
 *  pass through (see the collision groups in src/physics/world.ts). */
const PIECE_GROUPS = groups(GROUP_DEBRIS, GROUP_WORLD | GROUP_DEBRIS);
/** The bench top this adds: world geometry that debris is allowed to hit. */
const TOP_GROUPS = groups(GROUP_WORLD, GROUP_WORLD | GROUP_DEBRIS);

const MATT: Finish = [0.65, 0, 1];

interface Chunk {
  body: RAPIER.RigidBody;
  /** How many of the instanced mesh's voxels this piece owns, from the
   *  end of the ones before it. */
  count: number;
  /** Each voxel's offset from the body's origin, metres, flat xyz. */
  offsets: Float32Array;
  /** When the body started sleeping (performance.now), 0 while awake. */
  asleepSince: number;
  frozen: boolean;
}

/** One body, one collider per voxel (or the piece's box, from pieceParts).
 *  Rapier's compound shape is the natural fit, but it cannot be built in
 *  this vitest setup (the wasm heap is not reachable), so a compound that
 *  throws falls back to one cuboid per part: same physics, one body either
 *  way, and the mass and balance can be checked headless. */
function attachColliders(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  body: RAPIER.RigidBody,
  parts: Part[],
  density: number,
) {
  const desc = (p: Part) =>
    rapier.ColliderDesc.cuboid(p.half[0], p.half[1], p.half[2])
      .setTranslation(p.centre[0], p.centre[1], p.centre[2])
      .setDensity(density)
      .setFriction(DEBRIS.friction)
      .setRestitution(DEBRIS.restitution)
      .setCollisionGroups(PIECE_GROUPS);
  try {
    world.createCollider(
      rapier.ColliderDesc.compound(
        parts.map((p) => new rapier.Cuboid(p.half[0], p.half[1], p.half[2])),
        parts.map((p) => ({ x: p.centre[0], y: p.centre[1], z: p.centre[2] })),
        parts.map(() => ({ x: 0, y: 0, z: 0, w: 1 })),
      ),
      body,
    );
  } catch {
    for (const p of parts) world.createCollider(desc(p), body);
  }
}

/** benchTop: a fixed collider is added there while this exists, so pieces
 *  land on the bench even where the room's bench has no solid top. */
export function createDebris(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  benchTop: WorldBox,
): Debris {
  const group = new THREE.Group();
  scene.add(group);

  const voxels = createVoxels(DEBRIS.maxVoxels);
  const mesh = voxels.mesh;
  mesh.matrixAutoUpdate = false;
  mesh.count = 0;
  group.add(mesh);

  const grainGeo = new THREE.BoxGeometry(1, 1, 1);
  const grainMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const grainMesh = new THREE.InstancedMesh(grainGeo, grainMat, DEBRIS.maxGrains);
  grainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grainMesh.frustumCulled = false;
  grainMesh.matrixAutoUpdate = false;
  grainMesh.count = 0;
  grainMesh.castShadow = grainMesh.receiveShadow = true;
  group.add(grainMesh);

  // The bench top: a thin fixed box under the specimen.
  const topBody = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  world.createCollider(
    rapier.ColliderDesc.cuboid(benchTop.size[0] / 2, benchTop.size[1] / 2, benchTop.size[2] / 2)
      .setTranslation(benchTop.centre[0], benchTop.centre[1], benchTop.centre[2])
      .setRotation({ x: 0, y: Math.sin(benchTop.rotY / 2), z: 0, w: Math.cos(benchTop.rotY / 2) })
      .setFriction(DEBRIS.friction)
      .setRestitution(DEBRIS.restitution)
      .setCollisionGroups(TOP_GROUPS),
    topBody,
  );
  const topY = benchTop.centre[1] + benchTop.size[1] / 2;
  const cosT = Math.cos(benchTop.rotY), sinT = Math.sin(benchTop.rotY);

  // G7: sparks from metal pieces, dust puffs from the rest and from chips.
  const effects = createEffectsView(23);
  group.add(effects.group);
  /** Sparks or a puff where a piece broke free, at its middle. */
  const burst = (piece: DebrisPiece, turn: Quat, origin: Vec3) => {
    const n = piece.positions.length;
    if (!n) return;
    const mid: Vec3 = [0, 0, 0];
    for (const q of piece.positions) { mid[0] += q[0] / n; mid[1] += q[1] / n; mid[2] += q[2] / n; }
    const w = worldPoint(mid, turn, origin, scale);
    if ((piece.finishes?.[0]?.[1] ?? 0) >= 0.5) effects.sparks(w[0], w[1], w[2]);
    else effects.puff(w[0], w[1], w[2], piece.colours[0] ?? [0.7, 0.7, 0.7]);
  };

  const chunks: Chunk[] = [];
  /** Model scale of the last release, metres per lattice unit. */
  let scale = 0;
  let grains = new Grains(DEBRIS.maxGrains, 0.002, DEBRIS.grainGravity, 0.05, 11);
  let last = 0;

  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _bm = new THREE.Matrix4();
  const _im = new THREE.Matrix4();
  const _c = new THREE.Color();

  /** Bench top top where the point is over it, elsewhere far below. */
  const surface = (x: number, z: number) => {
    const dx = x - benchTop.centre[0], dz = z - benchTop.centre[2];
    const lx = dx * cosT + dz * sinT, lz = -dx * sinT + dz * cosT;
    if (Math.abs(lx) <= benchTop.size[0] / 2 && Math.abs(lz) <= benchTop.size[2] / 2) return topY;
    return topY - 1e3;
  };

  const clear = () => {
    for (const ch of chunks) world.removeRigidBody(ch.body);
    chunks.length = 0;
    mesh.count = 0;
    voxels.clear();
    grainMesh.count = 0;
    grains.clear();
    effects.clear();
  };

  /** Takes up the rig view's placement and scale (lattice units to world). */
  const frame = (toWorld: THREE.Matrix4) => {
    toWorld.decompose(_p, _q, _s);
    const newScale = _s.x; // uniform: the rig view scales all three axes alike
    if (newScale !== scale) {
      scale = newScale;
      grains = new Grains(DEBRIS.maxGrains, DEBRIS.grainSize * scale, DEBRIS.grainGravity * scale, DEBRIS.grainKick * scale, 11);
    }
    const turn: Quat = { x: _q.x, y: _q.y, z: _q.z, w: _q.w };
    const origin: Vec3 = [_p.x, _p.y, _p.z];
    return { turn, origin };
  };

  return {
    release(pieces, toWorld) {
      // The caps count every piece still alive: the projectile releases
      // every 100 ms, so a per-call cap let hundreds of bodies pile up.
      const plan = planRelease(
        pieces,
        Math.max(0, DEBRIS.maxVoxels - mesh.count),
        Math.max(0, DEBRIS.maxPieces - chunks.length),
      );
      const { turn, origin } = frame(toWorld);

      for (const piece of plan.solids) {
        const parts = pieceParts(piece, scale, DEBRIS.compoundMaxVoxels);
        const f = pieceFrame(piece, turn, origin, scale, DEBRIS.launchCap, DEBRIS.spinCap);
        const speed = Math.hypot(f.linvel[0], f.linvel[1], f.linvel[2]);
        const desc = rapier.RigidBodyDesc.dynamic()
          .setTranslation(f.translation[0], f.translation[1], f.translation[2])
          .setRotation(turn)
          .setLinearDamping(DEBRIS.linearDamping)
          .setAngularDamping(DEBRIS.angularDamping)
          .setCcdEnabled(speed > DEBRIS.ccdSpeed);
        const body = world.createRigidBody(desc);
        attachColliders(world, rapier, body, parts, pieceDensity(piece, parts));
        body.setLinvel({ x: f.linvel[0], y: f.linvel[1], z: f.linvel[2] }, true);
        body.setAngvel({ x: f.angvel[0], y: f.angvel[1], z: f.angvel[2] }, true);

        const offsets = voxelOffsets(piece, scale);
        const count = piece.positions.length;
        for (let i = 0; i < count; i++) {
          const c = piece.colours[i] ?? piece.colours[0] ?? [0.7, 0.7, 0.7];
          voxels.setFinish(mesh.count + i, piece.finishes?.[i] ?? MATT);
          mesh.setColorAt(mesh.count + i, _c.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace));
        }
        chunks.push({ body, count, offsets, asleepSince: 0, frozen: false });
        mesh.count += count;
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

      // Pieces over the caps crumble: one grain per voxel, at the look of
      // the hardness bench's dust.
      for (const piece of plan.dust) {
        for (let i = 0; i < piece.positions.length; i++) {
          const w = worldPoint(piece.positions[i]!, turn, origin, scale);
          const c = piece.colours[i] ?? [0.7, 0.7, 0.7];
          grains.spawn(w[0], w[1], w[2], grainColour(c, DEBRIS.grainDarken), DEBRIS.grainsPerVoxel);
        }
      }
      for (const piece of [...plan.solids, ...plan.dust]) burst(piece, turn, origin);
      if (chunks.length || pieces.length) last = performance.now();
    },

    chip(points, colours, toWorld) {
      const { turn, origin } = frame(toWorld);
      points.forEach((pt, i) => {
        const w = worldPoint(pt, turn, origin, scale);
        grains.spawn(w[0], w[1], w[2], grainColour(colours[i]!, DEBRIS.grainDarken), DEBRIS.chipsPerVoxel);
      });
      if (points.length) {
        const w = worldPoint(points[0]!, turn, origin, scale);
        effects.puff(w[0], w[1], w[2], colours[0]!);
      }
    },

    update() {
      const now = performance.now();
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;

      let n = 0;
      for (const ch of chunks) {
        const t = ch.body.translation();
        const r = ch.body.rotation();
        _bm.compose(_p.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(1, 1, 1));
        for (let i = 0; i < ch.count; i++) {
          _im.makeScale(scale, scale, scale);
          _im.setPosition(ch.offsets[i * 3]!, ch.offsets[i * 3 + 1]!, ch.offsets[i * 3 + 2]!);
          _im.premultiply(_bm);
          mesh.setMatrixAt(n++, _im);
        }
        if (ch.frozen) continue;
        if (ch.body.isSleeping()) {
          if (!ch.asleepSince) ch.asleepSince = now;
          else if (now - ch.asleepSince > DEBRIS.settleMs) {
            ch.body.setBodyType(rapier.RigidBodyType.KinematicPositionBased, false);
            ch.frozen = true;
          }
        } else ch.asleepSince = 0;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;

      grains.step(dt, surface);
      // Grains that missed the bench fall out of the room and go.
      const gone = grains.grains.filter((g) => g.y > topY - 0.6).length !== grains.grains.length;
      if (gone) grains.grains = grains.grains.filter((g) => g.y > topY - 0.6);
      let k = 0;
      for (const g of grains.grains) {
        _im.makeScale(scale * DEBRIS.grainSize, scale * DEBRIS.grainSize, scale * DEBRIS.grainSize);
        _im.setPosition(g.x, g.y, g.z);
        grainMesh.setMatrixAt(k, _im);
        grainMesh.setColorAt(k, _c.setRGB(g.rgb[0], g.rgb[1], g.rgb[2], THREE.SRGBColorSpace));
        k++;
      }
      grainMesh.count = k;
      effects.update(dt, topY);
      grainMesh.instanceMatrix.needsUpdate = true;
      if (grainMesh.instanceColor) grainMesh.instanceColor.needsUpdate = true;
    },

    clear,

    dispose() {
      clear();
      world.removeRigidBody(topBody);
      scene.remove(group);
      voxels.dispose();
      grainMesh.dispose();
      grainGeo.dispose();
      grainMat.dispose();
      effects.dispose();
    },
  };
}
