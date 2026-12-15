import { dataNeedText, selectionDef } from "../training/selection";
import { MEASURES } from "../training/measures";
import type { BenchKind, JobNeed } from "../core/types";
import type { NotebookEntry } from "../training/notebook";

// Pure row building for the notebook view: order, filter, text. No DOM.

/** Newest first, filtered by bench kind (or every kind), capped at 200. */
export function listRows(entries: readonly NotebookEntry[], filter: string): NotebookEntry[] {
  const out = entries.filter((e) => filter === "all" || e.kind === filter);
  return out.slice().reverse().slice(0, 200);
}

/** The bench kinds present in the entries, for the filter select. */
export function filterKinds(entries: readonly NotebookEntry[]): BenchKind[] {
  const out: BenchKind[] = [];
  for (const e of entries) if (!out.includes(e.kind)) out.push(e.kind);
  return out.sort();
}

/** "14:32" from a Date.now() timestamp. */
export function formatTime(ts: number): string {
  const d = new Date(ts);
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  return `${h}:${m}`;
}

/** "Density 2700 kg/m3, Mass 27 g": the entry's measures, in MEASURES order. */
export function measureText(e: NotebookEntry): string {
  const defs = MEASURES[e.kind] ?? [];
  const parts: string[] = [];
  for (const d of defs) {
    const v = e.measures[d.id];
    if (v === undefined) continue;
    const unit = d.unit ? ` ${d.unit}` : "";
    parts.push(`${d.label} ${formatNumber(v)}${unit}`);
  }
  return parts.join(", ");
}

/** Steps below keep the number tidy: whole-ish floats stay whole. */
function formatNumber(v: number): string {
  if (Math.abs(v) >= 100) return String(Math.round(v));
  if (Math.abs(v) >= 1) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 1000) / 1000);
}

/** "Tensile strength (tensile bench) at least 250 MPa". */
export function needsText(need: JobNeed): string {
  // P8: selection data, from the materials table, e.g. "Food contact: yes".
  if ("data" in need) return `${selectionDef(need.data)?.label ?? need.data}: ${dataNeedText(need)}`;
  const defs = MEASURES[need.kind] ?? [];
  const label = defs.find((m) => m.id === need.measure)?.label ?? need.measure;
  const unit = defs.find((m) => m.id === need.measure)?.unit ?? "";
  const op = need.op === ">=" ? "at least" : "at most";
  const value = formatNumber(need.value);
  return `${label} (${need.kind} bench) ${op} ${value}${unit ? ` ${unit}` : ""}`;
}

/** Entries whose subject is the picked candidate, for evidence ticks,
 *  newest first. Given the job's needs, only entries that can back one of
 *  them: a run on the need's bench that recorded the need's measure (the
 *  same rule the submit uses). */
export function evidenceFor(entries: readonly NotebookEntry[], pick: string, needs?: readonly JobNeed[]): NotebookEntry[] {
  const useful = (e: NotebookEntry) =>
    !needs || needs.some((n) => "kind" in n && n.kind === e.kind && e.measures[n.measure] !== undefined);
  return entries.filter((e) => e.subject === pick && useful(e)).slice().reverse();
}
