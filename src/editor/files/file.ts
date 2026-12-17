import type { Facility } from "../../core/types";
import { validateFacility } from "../../level/validate";
import { keptModels, type ModelData } from "../../model/embed";

// Pure helpers for the rooms screen and export/import. No DOM, tested headless.

/** The export file name: the room's own id, per the card. */
export function exportFileName(facility: Facility): string {
  const id = (facility.meta?.id ?? "").trim();
  return `${id || "room"}.json`;
}

export interface ImportResult {
  /** The facility, or undefined when errors says why not. */
  facility?: Facility;
  /** Model files the room file carried (`modelData`), by path. */
  models?: ModelData;
  errors: string[];
}

/** The exported file: the room, plus the model files it places as
 *  `modelData`. */
export function roomFileText(facility: Facility, models: ModelData): string {
  const modelData = keptModels(models, facility);
  const out = Object.keys(modelData).length ? { ...facility, modelData } : facility;
  return JSON.stringify(out, null, 2);
}

/** Reads an imported file's text. Structural problems are one error each;
 *  a structural pass that succeeds is checked by validateFacility. */
export function readRoomFile(text: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { errors: [`not a room file: ${(e as Error).message}`] };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { errors: ["not a room file: it is not an object"] };
  }
  const { modelData, ...rest } = data as Partial<Facility> & { modelData?: ModelData };
  const f = rest as Partial<Facility>;
  const errors: string[] = [];
  if (!f.meta || typeof f.meta !== "object") errors.push("missing meta");
  else {
    if (typeof f.meta.id !== "string" || !f.meta.id) errors.push("meta.id is missing");
    if (typeof f.meta.name !== "string") errors.push("meta.name is missing");
  }
  if (!Array.isArray(f.shell)) errors.push("missing shell boxes");
  else if (f.shell.length === 0 && !(f.models?.length)) errors.push("missing shell boxes or models");
  if (!f.playerStart || typeof f.playerStart !== "object") errors.push("missing playerStart");
  else if (!Array.isArray(f.playerStart.pos) || f.playerStart.pos.length !== 3) errors.push("playerStart.pos is missing");
  if (!Array.isArray(f.benches)) errors.push("missing benches");
  if (errors.length) return { errors };
  const problems = validateFacility(f as Facility);
  if (problems.length) return { errors: problems };
  return { facility: f as Facility, models: modelData ?? {}, errors: [] };
}
