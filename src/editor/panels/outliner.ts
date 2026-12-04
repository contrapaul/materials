// Pure outliner grouping: which rows sit under which heading.
import type { Facility } from "../../core/types";
import type { EntryKind, EntryRef } from "../types";

export interface OutlinerGroup { title: string; rows: EntryRef[] }

const LIST_KEY: Record<string, string> = { shell: "shell", prim: "prims", bench: "benches", door: "doors", light: "lights", model: "models" };

const TITLES: [string, EntryKind][] = [
  ["Models", "model"],
  ["Shell", "shell"],
  ["Prims", "prim"],
  ["Benches", "bench"],
  ["Doors", "door"],
  ["Lights", "light"],
];

export function groupOutliner(f: Facility): OutlinerGroup[] {
  const groups: OutlinerGroup[] = [];
  for (const [title, kind] of TITLES) {
    const list = (f as unknown as Record<string, { id: string }[] | undefined>)[LIST_KEY[kind]!] ?? [];
    if (list.length) groups.push({ title, rows: list.map((e) => ({ kind, id: e.id })) });
  }
  const start: EntryRef = { kind: "start", id: "start" };
  groups.push({ title: "Start", rows: [start] });
  if (f.lighting) groups.push({ title: "Lighting", rows: [{ kind: "lighting", id: "lighting" }] });
  if (f.voxels) groups.push({ title: "Voxels", rows: [{ kind: "voxels", id: "voxels" }] });
  return groups;
}
