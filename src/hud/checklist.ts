import type { Training } from "../training/engine";
import type { BenchKind } from "../core/types";

export interface ChecklistStationRow {
  id: string;
  benchKind: BenchKind | undefined;
  passed: boolean;
}

export interface ChecklistRow {
  id: string;
  title: string;
  done: boolean;
  /** Open (requires done) and not yet all-done. */
  open: boolean;
  locked: boolean;
  stations: ChecklistStationRow[];
}

/** Rows for the checklist panel: done and open items, with locked items
 *  greyed. Stations listed only for open items. */
export function checklistRows(training: Training): ChecklistRow[] {
  const benchKind = new Map(training.room.benches.map((b) => [b.id, b.kind]));
  const rows: ChecklistRow[] = [];
  for (const item of training.room.checklist ?? []) {
    const done = training.itemDone(item.id);
    const open = training.itemOpen(item);
    const stations = item.stations.map((sid) => {
      const s = training.station(sid);
      return {
        id: sid,
        benchKind: s ? benchKind.get(s.bench) : undefined,
        passed: training.progress.passed.includes(sid),
      };
    });
    rows.push({ id: item.id, title: item.title, done, open, locked: !open, stations });
  }
  return rows;
}

/** Where a ranking card's list starts: alphabetical, but never in the
 *  room's own listed order, which authors usually write as the answer. */
export function rankStart(subjects: readonly string[]): string[] {
  const sorted = [...subjects].sort((a, b) => a.localeCompare(b));
  if (subjects.length > 1 && sorted.every((s, i) => s === subjects[i])) sorted.push(sorted.shift()!);
  return sorted;
}
