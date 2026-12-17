import editorJson from "../../data/editor.json";
import type { Facility } from "../core/types";
import { registerModel } from "./index";

// Model files imported in the editor, kept as base64 text by path
// ("models/<name>"): beside the room in the browser's store, and inside an
// exported room file as `modelData`. Not in the room itself, which the
// editor copies on every edit for undo.

export type ModelData = Record<string, string>;

export function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text: string): ArrayBuffer {
  const s = atob(text);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes.buffer;
}

/** Loads every kept model into the model cache, so the room draws them as
 *  if they were under public/models/. */
export async function registerModels(models: ModelData | undefined) {
  for (const [file, text] of Object.entries(models ?? {})) await registerModel(file, fromBase64(text));
}

/** Only the models the room still places. */
export function keptModels(models: ModelData, f: Facility): ModelData {
  const used = new Set((f.models ?? []).map((m) => m.file));
  return Object.fromEntries(Object.entries(models).filter(([file]) => used.has(file)));
}

/** Why a model file is too big to import, or null. */
export function modelSizeProblem(name: string, bytes: number): string | null {
  const max = editorJson.maxModelBytes;
  return bytes > max ? `${name} is ${(bytes / 1e6).toFixed(1)} MB, over the limit of ${(max / 1e6).toFixed(0)} MB a model.` : null;
}
