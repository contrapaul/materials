import type { Facility } from "../core/types";
import type { EntryKind, EntryRef } from "./types";
import { isTrainingKind, removeRefs, renameRefs } from "./training/refs";

// The room being edited, with undo and redo. Rooms are small (a few hundred
// entries), so every edit stores a JSON snapshot of the room before it
// instead of DART's per-command inverse. Pure: no DOM, tested headless.

const MAX_UNDO = 200;

/** Which Facility list holds each listed kind. */
const LISTS = { shell: "shell", prim: "prims", light: "lights", bench: "benches", door: "doors", model: "models", item: "checklist", station: "stations", job: "jobs", line: "lines" } as const;
type ListKind = keyof typeof LISTS;
const isList = (k: EntryKind): k is ListKind => k in LISTS;

type Entry = { id: string };

export class FacilityDoc {
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners: (() => void)[] = [];

  constructor(public facility: Facility) {}

  /** Called after every edit, undo and redo. */
  onChange(fn: () => void) {
    this.listeners.push(fn);
  }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  /** One undoable step. fn mutates the room in place. */
  edit(fn: (f: Facility) => void) {
    const before = JSON.stringify(this.facility);
    fn(this.facility);
    if (JSON.stringify(this.facility) === before) return;
    this.undoStack.push(before);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack.length = 0;
    this.emit();
  }

  undo() {
    const s = this.undoStack.pop();
    if (s === undefined) return;
    this.redoStack.push(JSON.stringify(this.facility));
    this.facility = JSON.parse(s);
    this.emit();
  }

  redo() {
    const s = this.redoStack.pop();
    if (s === undefined) return;
    this.undoStack.push(JSON.stringify(this.facility));
    this.facility = JSON.parse(s);
    this.emit();
  }

  /** The entry a ref names, or undefined. Single kinds return their object. */
  get(ref: EntryRef): object | undefined {
    const f = this.facility;
    if (isList(ref.kind)) return (f[LISTS[ref.kind]] as Entry[] | undefined)?.find((e) => e.id === ref.id);
    if (ref.kind === "start") return f.playerStart;
    if (ref.kind === "voxels") return f.voxels;
    if (ref.kind === "lighting") return f.lighting;
    // P10: the induction list lives on the room itself; change(training,
    // { induction }) sets it.
    if (ref.kind === "training") return f;
    return f.meta;
  }

  /** Every listed entry of a kind (empty for single kinds). */
  list(kind: EntryKind): Entry[] {
    return isList(kind) ? ((this.facility[LISTS[kind]] as Entry[] | undefined) ?? []) : [];
  }

  /** A free id like "prim-3". */
  nextId(kind: EntryKind): string {
    const used = new Set(this.allIds());
    for (let i = 1; ; i++) if (!used.has(`${kind}-${i}`)) return `${kind}-${i}`;
  }

  allIds(): string[] {
    return (Object.keys(LISTS) as ListKind[]).flatMap((k) => this.list(k).map((e) => e.id));
  }

  /** Adds a listed entry (its id must be free). Returns its ref. */
  add(kind: ListKind, entry: Entry): EntryRef {
    this.edit((f) => {
      const key = LISTS[kind];
      const list = ((f as unknown as Record<string, Entry[] | undefined>)[key] ??= []);
      list.push(entry);
    });
    return { kind, id: entry.id };
  }

  /** Merges fields into an entry. */
  change(ref: EntryRef, patch: object) {
    this.edit(() => {
      const e = this.get(ref);
      if (e) Object.assign(e, patch);
    });
  }

  /** Removes listed entries; single kinds are ignored. */
  remove(refs: EntryRef[]) {
    this.edit((f) => {
      for (const r of refs) {
        if (!isList(r.kind)) continue;
        const key = LISTS[r.kind];
        const list = (f as unknown as Record<string, Entry[] | undefined>)[key];
        if (list) (f as unknown as Record<string, Entry[]>)[key] = list.filter((e) => e.id !== r.id);
        // Training entries and benches are named by other entries: drop those.
        if (isTrainingKind(r.kind) || r.kind === "bench") removeRefs(f, r.kind, r.id);
      }
    });
  }

  /** Renames a listed entry and every reference to it. False if the new id
   *  is empty or taken. */
  rename(ref: EntryRef, to: string): boolean {
    to = to.trim();
    if (!to || to === ref.id || !isList(ref.kind) || this.allIds().includes(to)) return false;
    this.edit((f) => {
      const e = this.get(ref) as Entry | undefined;
      if (!e) return;
      e.id = to;
      if (isTrainingKind(ref.kind) || ref.kind === "bench") renameRefs(f, ref.kind, ref.id, to);
    });
    return true;
  }

  /** Copies listed entries with new ids, offset by `offset` metres on x.
   *  Returns the new refs. */
  duplicate(refs: EntryRef[], offset = 0.5): EntryRef[] {
    const out: EntryRef[] = [];
    this.edit((f) => {
      for (const r of refs) {
        if (!isList(r.kind)) continue;
        const src = this.get(r) as (Entry & { pos?: number[] }) | undefined;
        if (!src) continue;
        const copy = JSON.parse(JSON.stringify(src)) as Entry & { pos?: number[] };
        copy.id = this.nextId(r.kind);
        if (copy.pos) copy.pos[0]! += offset;
        ((f as unknown as Record<string, Entry[] | undefined>)[LISTS[r.kind]] ??= []).push(copy);
        out.push({ kind: r.kind, id: copy.id });
      }
    });
    return out;
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }
}

/** An empty room: floor, four walls, a start. Names are Paul's to write. */
export function newFacility(id: string): Facility {
  return {
    meta: { id, name: "[Paul]", author: "[Paul]" },
    shell: [
      { id: "floor", pos: [0, -0.1, 0], size: [12, 0.2, 10], material: "floor-concrete" },
      { id: "wall-n", pos: [0, 1.75, -5.1], size: [12.4, 3.5, 0.2], material: "wall-white" },
      { id: "wall-s", pos: [0, 1.75, 5.1], size: [12.4, 3.5, 0.2], material: "wall-white" },
      { id: "wall-w", pos: [-6.1, 1.75, 0], size: [0.2, 3.5, 10], material: "wall-white" },
      { id: "wall-e", pos: [6.1, 1.75, 0], size: [0.2, 3.5, 10], material: "wall-white" },
    ],
    playerStart: { pos: [0, 0, 3.5], yaw: 0 },
    benches: [],
  };
}
