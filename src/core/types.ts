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
  /** P9: buildings and other models made in CAD (Fusion) and exported to
   *  a mesh file under public/models/. Drawn as they are and solid where
   *  collide is not false. A room may have models and no shell boxes. */
  models?: FacilityModel[];
  lights?: FacilityLight[];
  lighting?: FacilityLighting;
  playerStart: { pos: Vec3; yaw: number };
  benches: BenchDef[];
  doors?: FacilityDoor[];
  /** P7 training: the intern checklist, its stations, client jobs and the
   *  supervisor's lines. All wording is Paul's. */
  checklist?: ChecklistItem[];
  stations?: Station[];
  jobs?: ClientJob[];
  lines?: VoiceLine[];
  /** Line ids played in order when the room first loads (the induction). */
  induction?: string[];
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

/** A mesh file placed in the room (P9). Loaded by src/model/. */
export interface FacilityModel {
  id: string;
  /** Path under public/, e.g. "models/lab.obj". The extension picks the
   *  loader: MODEL_FORMATS in src/model/index.ts. */
  file: string;
  /** Where the model's origin goes, metres. */
  pos: Vec3;
  /** Degrees about Y, applied after upAxis. */
  rotY?: number;
  /** Metres per model unit: 0.001 for a file in millimetres, 0.01 for
   *  centimetres, 1 for metres. Default 1. */
  scale?: number;
  /** Which way is up in the file. CAD files are often Z up; the game is
   *  Y up. Default "y". */
  upAxis?: "y" | "z";
  /** false: drawn only, nothing collides with it. Default true. */
  collide?: boolean;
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
  /** spot only: half the cone in radians (0.5 if left out), and how much of
   *  it fades out, 0 to 1 (0.4 if left out). */
  angle?: number;
  penumbra?: number;
  castShadow?: boolean;
}

export interface FacilityLighting {
  ambient: string;
  ambientIntensity: number;
  background: string;
  /** Strength of the sun-like key light; 2.2 if left out. 0 for a closed
   *  room: rigs ignore shadows, so it would reach them through the ceiling. */
  sun?: number;
}

/** The kinds of bench. impact is the Charpy-style striker, hardness the
 *  indenter, scale the weigh station (P3). More arrive in P4 to P6. */
export const BENCH_KINDS = ["tensile", "press", "impact", "hardness", "scale", "furnace", "expansion", "hotplate", "multimeter", "testbed", "drop", "container", "layup", "smart", "projectile", "bend", "mechanism", "bridge", "helmet", "vehicle", "furniture"] as const;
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
  /** Checklist item ids that must all be done before the bench can be
   *  used (P7). Empty or unset: always usable. */
  requires?: string[];
}

/** A door that stays locked until checklist items are done (P7 wires the
 *  checklist; P1 only draws it and blocks the way). */
export interface FacilityDoor extends Box {
  id: string;
  /** Checklist item ids that must all be done. Empty: always open. */
  requires: string[];
}

// ---------------------------------------------------------------- training (P7)

/** One line of the intern checklist, done when all its stations are passed. */
export interface ChecklistItem {
  id: string;
  /** [Paul] */
  title: string;
  /** Station ids, in the order the HUD lists them. */
  stations: string[];
  /** Item ids that must be done before this one opens. */
  requires?: string[];
  /** Line id played when the item is done. */
  doneLine?: string;
}

/** A guided task at one bench. */
export interface Station {
  id: string;
  /** The bench id it happens at. */
  bench: string;
  /** [Paul] What the supervisor asks for. The HUD adds a plain goal line
   *  made from the pass condition (goalText in src/training/engine.ts). */
  task: string;
  pass: PassCondition;
  /** Line ids: when the player first uses the bench for this station, and
   *  when it is passed. */
  startLine?: string;
  passLine?: string;
}

/** How a station is passed. Measures are named per bench kind in
 *  src/training/measures.ts (MEASURES); subjects are what a run tested
 *  (a material name, or a foundation, lay-up or behaviour). */
export type PassCondition =
  /** Finish count runs at the station's bench, of the subject if given. */
  | { type: "run"; subject?: string; count?: number }
  /** Type the measure for the subject, within tolerance (a fraction) of
   *  the player's own latest run of it at this bench. */
  | { type: "answer"; measure: string; subject: string; tolerance: number }
  /** Put the subjects in order of the measure, highest first, using the
   *  player's own runs at this bench (each must have been run). */
  | { type: "rank"; measure: string; subjects: string[] };

/** A client's request: pick a candidate and back it with notebook entries. */
export interface ClientJob {
  id: string;
  /** [Paul] */
  title: string;
  /** [Paul] */
  brief: string;
  /** Checklist item ids that must be done before the job is offered. */
  requires?: string[];
  /** Subjects the client will accept a pick from. */
  candidates: string[];
  /** What the pick must measure up to, from evidence the player attaches:
   *  a run of the picked subject on a bench of this kind with this measure. */
  needs: JobNeed[];
  /** Line ids for a pick that passes and one that fails. */
  passLine?: string;
  failLine?: string;
}

/** What a job asks of the pick: a measure from the player's own runs, or
 *  (P8) selection data from the materials table, which needs no evidence. */
export type JobNeed = MeasureNeed | DataNeed;

export interface MeasureNeed {
  kind: BenchKind;
  measure: string;
  op: ">=" | "<=";
  value: number;
}

/** data: a field of SELECTION (src/training/selection.ts). Numbers take
 *  ">=" or "<="; words take "is" with one accepted word or a list. */
export type DataNeed =
  | { data: string; op: ">=" | "<="; value: number }
  | { data: string; op: "is"; value: string | string[] };

/** A recorded line. Without audio the subtitle shows for a time set by its
 *  length. */
export interface VoiceLine {
  id: string;
  /** [Paul] Who speaks (the supervisor's name). */
  speaker?: string;
  /** [Paul] The subtitle. */
  text: string;
  /** A file under public/audio/, e.g. "audio/welcome.mp3". */
  audio?: string;
}

// ---------------------------------------------------------------- runtime

/** What the room builder returns. */
export interface BuiltFacility {
  group: THREE.Group;
  /** Called every frame (voxel remesh polling and similar). True while
   *  something in the room is moving, so its shadows need drawing again. */
  update(dt: number): boolean;
  /** Open a locked door: its box and collider go (P7). */
  openDoor(id: string): void;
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
  /** P11: the voxels' object; its world matrix takes lattice units (a
   *  node's position) to world metres. */
  voxels: THREE.Object3D;
  /** P11: per node, 1 = not drawn (handed to debris). Set by the bench. */
  hidden: Uint8Array;
  /** Tint each voxel by how loaded it is. Off: material colour, darkened
   *  only where bonds have broken. Set by the bench. */
  showStress: boolean;
  /** Helmet and vehicle scenes: draw only the back half, to see inside. Set by the bench. */
  cut: boolean;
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
