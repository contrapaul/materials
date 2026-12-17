// Editor contracts for P2. Frozen by the lead: roles ask in
// docs/requests/<role>.md for a change instead of editing this file.

import type * as THREE from "three";
import type { Facility } from "../core/types";
import type { FacilityDoc } from "./doc";

/** What can be selected. Single things (start, voxels, lighting, meta,
 *  training) use their kind as their id. P10: item (checklist), station, job
 *  and line are the training lists; training is the room's induction. */
export type EntryKind = "shell" | "prim" | "light" | "bench" | "door" | "model" | "item" | "station" | "job" | "line" | "training" | "start" | "voxels" | "lighting" | "meta";

export interface EntryRef {
  kind: EntryKind;
  id: string;
}

/** A click or hover in the 3D view, given to the armed tool. */
export interface PickHit {
  /** World point on the surface hit, metres. */
  point: THREE.Vector3;
  /** World normal of the face hit. */
  normal: THREE.Vector3;
  /** The entry hit, if the mesh carried one (userData.entry). */
  entry: EntryRef | null;
  /** 0 left, 2 right. */
  button: number;
  shift: boolean;
  /** The camera's world position when the pick was made, if the view knows it. */
  eye?: THREE.Vector3;
  /** P9: cast a ray against the room (not markers or previews); distance to
   *  the first surface within max, or null. */
  cast?(origin: THREE.Vector3, dir: THREE.Vector3, max: number): number | null;
}

/** A palette tool. The view calls it on clicks and hovers while it is armed.
 *  Tools change the room only through editor.doc. */
export interface Tool {
  /** Unique, for example "place-prim" or "voxel-paint". */
  id: string;
  /** Palette button label. */
  label: string;
  /** One line shown while armed. */
  hint: string;
  /** Pointer down on a surface. */
  onPick(hit: PickHit, editor: Editor): void;
  /** Pointer moved over a surface (null: off everything). For a preview. */
  onHover?(hit: PickHit | null, editor: Editor): void;
  /** A preview object the view adds to its scene while the tool is armed. */
  preview?: THREE.Object3D;
}

export type EditorEvent = "change" | "select" | "tool";

/** The one object every editor module is given. */
export interface Editor {
  readonly doc: FacilityDoc;
  /** Model files imported into this room, by path: saved and exported with
   *  it (src/model/embed.ts). */
  readonly models: Record<string, string>;
  /** The stored room id (IndexedDB key) being edited. */
  roomId: string;
  readonly selection: readonly EntryRef[];
  select(refs: EntryRef[]): void;
  readonly tools: readonly Tool[];
  /** The armed tool, or null for select and move. */
  readonly tool: Tool | null;
  setTool(id: string | null): void;
  /** change: the doc changed (also after undo and redo). select: the
   *  selection changed. tool: the armed tool changed. */
  on(event: EditorEvent, fn: () => void): void;
  /** The current room (same object as doc.facility). */
  readonly facility: Facility;
  /** P10: save the room and open it in the game, from checklist item `at`
   *  if given. Set by the files module (src/editor/files/). */
  play?(at?: string): Promise<void>;
}
