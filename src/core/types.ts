// Shared contracts for P1. Frozen by the lead: builders read these, and ask
// in docs/requests/<role>.md for a change instead of editing this file.
//
// The facility format is a subset of DART's Level format (src/level/format.ts
// in the dart repo), with the same field names, so the P2 editor port can
// reuse DART's editor panels. New things (benches, checklist doors) are
// additions, not renames.

import type * as THREE from "three";

export type Vec3 = [number, number, number];

/** One room or wing of the facility, loaded from data/rooms/<id>.json. */
export interface Facility {
  meta: { id: string; name: string; author?: string };
  /** Walls, floor, ceiling: fixed boxes, never destructible. Same as DART. */
  shell: ShellBox[];
  /** Furniture and trim: fixed boxes or decor. Same as DART's Prim, minus
   *  hazards, triggers and breakables. */
  prims?: Prim[];
  /** Painted voxel blocks (a later editor paints these). Filled into one
   *  VoxelVolume and drawn with DART's VolumeMesh. Size is the voxel edge. */
  voxels?: VoxelLayer;
  lights?: FacilityLight[];
  lighting?: FacilityLighting;
  playerStart: { pos: Vec3; yaw: number };
  benches: BenchDef[];
  doors?: FacilityDoor[];
}

export interface Box {
  /** Centre, metres. */
  pos: Vec3;
  /** Full size, metres. */
  size: Vec3;
}

export interface ShellBox extends Box {
  id: string;
  /** A name in data/voxels.json (used for its colour). */
  material: string;
  rotY?: number;
  /** A surface name from data/surfaces.json, if any. */
  surface?: string;
}

export interface Prim extends Box {
  id: string;
  shape: "box" | "cylinder";
  /** Degrees, XYZ. */
  rot?: Vec3;
  colour: string;
  /** solid collides; decor is drawn only. */
  behaviour: "solid" | "decor";
  /** A surface name from the look role's data/surfaces.json, if any. */
  surface?: string;
}

export interface VoxelLayer {
  /** Voxel edge, metres. */
  size: number;
  /** World position of voxel (0,0,0)'s corner. */
  origin: Vec3;
  /** Filled boxes in voxel coordinates: [x0,y0,z0, x1,y1,z1] inclusive,
   *  with a material name from data/voxels.json. */
  fills: { min: Vec3; max: Vec3; material: string }[];
}

export interface FacilityLight {
  id: string;
  kind: "point" | "spot" | "rect";
  pos: Vec3;
  rot?: Vec3;
  colour: string;
  intensity: number;
  range: number;
  /** rect only: width and height, metres. */
  rectSize?: [number, number];
  castShadow?: boolean;
}

export interface FacilityLighting {
  ambient: string;
  ambientIntensity: number;
  background: string;
}

/** The kinds of bench. impact is the Charpy-style striker, hardness the
 *  indenter, scale the weigh station (P3). More arrive in P4 to P6. */
export const BENCH_KINDS = ["tensile", "press", "impact", "hardness", "scale", "furnace", "expansion", "hotplate", "multimeter", "testbed", "drop", "container", "layup", "smart"] as const;
export type BenchKind = (typeof BENCH_KINDS)[number];

/** A test station: walk up, press use, and the view moves to its camera. */
export interface BenchDef {
  id: string;
  kind: BenchKind;
  /** Centre of the bench top surface, metres (where a rig sits). */
  pos: Vec3;
  /** Radians about Y; 0 means the operator stands on the +z side facing -z. */
  facing: number;
  /** The locked bench view. Omitted: a default in front of and above pos. */
  camera?: { pos: Vec3; target: Vec3; fov?: number };
  /** Metres: how close the player must be to use it. */
  reach?: number;
}

/** A door that stays locked until checklist items are done (P7 wires the
 *  checklist; P1 only draws it and blocks the way). */
export interface FacilityDoor extends Box {
  id: string;
  /** Checklist item ids that must all be done. Empty: always open. */
  requires: string[];
}

// ---------------------------------------------------------------- runtime

/** What the room builder returns. */
export interface BuiltFacility {
  group: THREE.Group;
  /** Called every frame (voxel remesh polling and similar). */
  update(dt: number): void;
  dispose(): void;
}

/** A 3D view of one rig and its specimen, owned by the specimen role. It
 *  reads the solver's Lattice (src/sim/lattice.ts) and never writes it. */
export interface RigView {
  /** Placed by the bench at the bench top; local +y is up, local -z faces
   *  away from the operator. Units are metres. */
  group: THREE.Group;
  /** Redraw from lattice.state. exaggeration multiplies displacement from
   *  rest, as in the spike page. */
  update(exaggeration: number): void;
  dispose(): void;
}

/** Built meshes carry `userData.entry = { kind, id }` (an EntryRef from
 *  src/editor/types.ts) so the editor can pick them. The voxel layer's group
 *  carries { kind: "voxels", id: "voxels" }. */

/** The state a bench gives its panel and its rig view. */
export interface BenchSession {
  def: BenchDef;
  /** Started by the bench when the player enters; null before that. */
  view: RigView | null;
}
