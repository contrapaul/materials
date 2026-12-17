import type { Facility } from "./types";
import { registerModels, type ModelData } from "../model/embed";

// Rooms Paul builds in the editor live in this browser's IndexedDB until he
// exports them as JSON files and commits them to data/rooms/. Built-in
// rooms are the committed files. Copied in shape from DART's editor store.

export interface StoredRoom {
  id: string;
  facility: Facility;
  /** Date.now() of the last save. */
  updated: number;
  /** Model files imported in the editor, by path (src/model/embed.ts). */
  models?: ModelData;
}

const DB = "materials-lab";
const STORE = "rooms";

/** The committed rooms, by id (the file name). */
export const BUILTIN_ROOMS: Record<string, Facility> = Object.fromEntries(
  Object.entries(import.meta.glob("../../data/rooms/*.json", { eager: true, import: "default" })).map(
    ([path, f]) => [path.replace(/^.*\/(.*)\.json$/, "$1"), f as Facility],
  ),
);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const listRooms = () => run<StoredRoom[]>("readonly", (s) => s.getAll());
export const getRoom = (id: string) => run<StoredRoom | undefined>("readonly", (s) => s.get(id));
export const putRoom = (r: StoredRoom) => run("readwrite", (s) => s.put(r));
export const deleteRoom = (id: string) => run("readwrite", (s) => s.delete(id));

/** `?room=` value: a built-in id, or `local:<id>` for a stored room (its
 *  imported models are loaded too).
 *  Missing or unknown: the training room. */
export async function loadRoom(param: string | null): Promise<Facility> {
  if (param?.startsWith("local:")) {
    const r = await getRoom(param.slice(6)).catch(() => undefined);
    if (r) { await registerModels(r.models); return r.facility; }
  } else if (param && BUILTIN_ROOMS[param]) return BUILTIN_ROOMS[param]!;
  return BUILTIN_ROOMS.training!;
}
