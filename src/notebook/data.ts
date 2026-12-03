import { MATERIALS, type Material, FAMILIES } from "../sim/materials";
import { SELECTION, selectionValue, dataNeedMet, selectionDef, type SelectionField } from "../training/selection";
import type { DataNeed } from "../core/types";

// Pure data-panel logic: table rows, sorting, filtering, formatting, and
// the per-need met/not marks for the job board. No DOM.

export type SortDir = "asc" | "desc";

/** Format a number to 2 significant figures. */
export function formatNumber(v: number): string {
  if (v === 0) return "0";
  const mag = Math.floor(Math.log10(Math.abs(v)));
  const decimals = Math.max(0, 1 - mag);
  const s = v.toFixed(decimals);
  return String(Number(s));
}

/** Display string for one field of one material. */
export function fieldText(m: Material, id: SelectionField): string {
  const v = selectionValue(m, id);
  if (typeof v === "number") return formatNumber(v);
  return String(v);
}

function wordRank(id: SelectionField, v: string): number {
  const def = SELECTION.find((d) => d.id === id);
  const idx = def?.values?.indexOf(v) ?? -1;
  // Unknown words sort last.
  return idx === -1 ? (def?.values?.length ?? 0) : idx;
}

/** Sort materials by a SELECTION field (or name/family), with direction. */
export function sortMaterials(materials: readonly Material[], key: string, dir: SortDir): Material[] {
  const mul = dir === "asc" ? 1 : -1;
  const out = [...materials];
  out.sort((a, b) => {
    let cmp = 0;
    if (key === "name") cmp = a.name.localeCompare(b.name);
    else if (key === "family") cmp = a.family.localeCompare(b.family) || a.name.localeCompare(b.name);
    else {
      const av = selectionValue(a, key as SelectionField);
      const bv = selectionValue(b, key as SelectionField);
      if (typeof av === "number" && typeof bv === "number") cmp = av - bv;
      else cmp = wordRank(key as SelectionField, String(av)) - wordRank(key as SelectionField, String(bv));
    }
    return cmp * mul;
  });
  return out;
}

/** Filter by family ("all" keeps everything). */
export function filterFamily(materials: readonly Material[], family: string): Material[] {
  return family === "all" ? [...materials] : materials.filter((m) => m.family === family);
}

/** Families present in MATERIALS, in PLAN order, for the filter select. */
export function familyOptions(materials: readonly Material[] = MATERIALS): string[] {
  const present = new Set(materials.map((m) => m.family));
  return ["all", ...FAMILIES.filter((f) => present.has(f))];
}

/** Number of significant figures used to show numbers in the table. */
export const FIELD_COLUMNS = SELECTION;

/** The data-need mark for a picked candidate: a tick/cross and the value. */
export interface NeedMark {
  met: boolean;
  valueText: string;
}

export function dataNeedMark(need: DataNeed, material: Material | undefined): NeedMark {
  if (!material) return { met: false, valueText: "[Paul]" };
  const v = selectionValue(material, need.data as SelectionField);
  const valueText = typeof v === "number" ? formatNumber(v) : String(v);
  return { met: dataNeedMet(need, v), valueText };
}

export function needLabel(need: DataNeed): string {
  return selectionDef(need.data)?.label ?? need.data;
}
