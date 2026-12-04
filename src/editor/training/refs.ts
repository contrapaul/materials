import type { ChecklistItem, ClientJob, Facility, Station, VoiceLine } from "../../core/types";

// Training data in the editor (P10): checklist items, stations, client jobs
// and voice lines. They point at each other and at benches and doors by
// id, so renaming or deleting one has to follow its references. Pure: no
// DOM, tested headless.

/** The editor's kinds for training entries, and the Facility list each
 *  lives in. */
export const TRAINING_LISTS = { item: "checklist", station: "stations", job: "jobs", line: "lines" } as const;
export type TrainingKind = keyof typeof TRAINING_LISTS;
export const TRAINING_KINDS = Object.keys(TRAINING_LISTS) as TrainingKind[];

export function isTrainingKind(k: string): k is TrainingKind {
  return k in TRAINING_LISTS;
}

/** A new entry with Paul's words left as [Paul]. */
export function newTrainingEntry(kind: TrainingKind, id: string, f: Facility): ChecklistItem | Station | ClientJob | VoiceLine {
  switch (kind) {
    case "item": return { id, title: "[Paul]", stations: [] };
    case "station": return { id, bench: f.benches[0]?.id ?? "", task: "[Paul]", pass: { type: "run" } };
    case "job": return { id, title: "[Paul]", brief: "[Paul]", candidates: [], needs: [] };
    case "line": return { id, text: "[Paul]" };
  }
}

/** Every place an id is used, as [where, field] pairs, e.g. ["item pull-test", "stations"]. */
export function usedBy(f: Facility, kind: TrainingKind | "bench", id: string): string[] {
  const out: string[] = [];
  forEachRef(f, kind, (where, field, list, i) => { if (list[i] === id) out.push(`${where} ${field}`); });
  return out;
}

/** Point every reference to `from` at `to` (the entry itself is renamed by the caller). */
export function renameRefs(f: Facility, kind: TrainingKind | "bench", from: string, to: string) {
  forEachRef(f, kind, (_w, _f, list, i) => { if (list[i] === from) list[i] = to; });
}

/** Drop every reference to `id` (after the entry itself is removed). Single
 *  references (a line on a station, a station's bench) are cleared. */
export function removeRefs(f: Facility, kind: TrainingKind | "bench", id: string) {
  forEachRef(f, kind, (_w, _f, list, i) => { if (list[i] === id) list[i] = ""; });
  // Lists drop the emptied slots; single fields set to "" are deleted.
  for (const item of f.checklist ?? []) {
    item.stations = item.stations.filter(Boolean);
    if (item.requires) item.requires = item.requires.filter(Boolean);
    if (item.doneLine === "") delete item.doneLine;
  }
  for (const s of f.stations ?? []) {
    if (s.startLine === "") delete s.startLine;
    if (s.passLine === "") delete s.passLine;
  }
  for (const j of f.jobs ?? []) {
    if (j.requires) j.requires = j.requires.filter(Boolean);
    if (j.passLine === "") delete j.passLine;
    if (j.failLine === "") delete j.failLine;
  }
  for (const b of f.benches) if (b.requires) b.requires = b.requires.filter(Boolean);
  for (const d of f.doors ?? []) d.requires = d.requires.filter(Boolean);
  if (f.induction) f.induction = f.induction.filter(Boolean);
}

/** Calls fn(where, field, holder, index) for every slot that can hold an id
 *  of `kind`. Single fields are passed as a one-slot proxy array. */
function forEachRef(
  f: Facility,
  kind: TrainingKind | "bench",
  fn: (where: string, field: string, list: string[], i: number) => void,
) {
  const each = (where: string, field: string, list: string[] | undefined) => {
    if (list) for (let i = 0; i < list.length; i++) fn(where, field, list, i);
  };
  const single = <T extends object>(where: string, field: string, obj: T, key: keyof T) => {
    const v = obj[key];
    if (typeof v !== "string") return;
    const box = [v];
    fn(where, field, box, 0);
    if (box[0] !== v) (obj as Record<keyof T, unknown>)[key] = box[0];
  };
  switch (kind) {
    case "item":
      for (const i of f.checklist ?? []) each(`item ${i.id}`, "requires", i.requires);
      for (const b of f.benches) each(`bench ${b.id}`, "requires", b.requires);
      for (const d of f.doors ?? []) each(`door ${d.id}`, "requires", d.requires);
      for (const j of f.jobs ?? []) each(`job ${j.id}`, "requires", j.requires);
      break;
    case "station":
      for (const i of f.checklist ?? []) each(`item ${i.id}`, "stations", i.stations);
      break;
    case "line":
      for (const i of f.checklist ?? []) single(`item ${i.id}`, "doneLine", i, "doneLine");
      for (const s of f.stations ?? []) { single(`station ${s.id}`, "startLine", s, "startLine"); single(`station ${s.id}`, "passLine", s, "passLine"); }
      for (const j of f.jobs ?? []) { single(`job ${j.id}`, "passLine", j, "passLine"); single(`job ${j.id}`, "failLine", j, "failLine"); }
      each("training", "induction", f.induction);
      break;
    case "bench":
      for (const s of f.stations ?? []) single(`station ${s.id}`, "bench", s, "bench");
      break;
    case "job":
      break; // nothing points at a job
  }
}
