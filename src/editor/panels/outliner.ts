// Pure outliner grouping: which rows sit under which heading.
import type { Facility } from "../../core/types";
import type { EntryKind, EntryRef } from "../types";

/** kind: the listed kind the group shows, if it is a list. */
export interface OutlinerGroup { title: string; rows: EntryRef[]; kind?: EntryKind }

const LIST_KEY: Record<string, string> = { shell: "shell", prim: "prims", bench: "benches", door: "doors", light: "lights", model: "models", item: "checklist", station: "stations", job: "jobs", line: "lines" };

const TITLES: [string, EntryKind][] = [
  ["Models", "model"],
  ["Shell", "shell"],
  ["Prims", "prim"],
  ["Benches", "bench"],
  ["Doors", "door"],
  ["Lights", "light"],
];

const TRAINING_TITLES: [string, EntryKind][] = [
  ["Checklist", "item"],
  ["Stations", "station"],
  ["Jobs", "job"],
  ["Lines", "line"],
];

export function groupOutliner(f: Facility): OutlinerGroup[] {
  const groups: OutlinerGroup[] = [];
  for (const [title, kind] of TITLES) {
    const list = (f as unknown as Record<string, { id: string }[] | undefined>)[LIST_KEY[kind]!] ?? [];
    if (list.length) groups.push({ title, kind, rows: list.map((e) => ({ kind, id: e.id })) });
  }
  // P10 training lists: shown even when empty, so they can be added to.
  for (const [title, kind] of TRAINING_TITLES) {
    const list = (f as unknown as Record<string, { id: string }[] | undefined>)[LIST_KEY[kind]!] ?? [];
    groups.push({ title, kind, rows: list.map((e) => ({ kind, id: e.id })) });
  }
  groups.push({ title: "Induction", rows: [{ kind: "training", id: "training" }] });
  const start: EntryRef = { kind: "start", id: "start" };
  groups.push({ title: "Start", rows: [start] });
  if (f.lighting) groups.push({ title: "Lighting", rows: [{ kind: "lighting", id: "lighting" }] });
  if (f.voxels) groups.push({ title: "Voxels", rows: [{ kind: "voxels", id: "voxels" }] });
  return groups;
}
