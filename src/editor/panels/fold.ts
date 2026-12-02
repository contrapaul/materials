// Outliner fold state: module Set + localStorage, same shape as DART.
const KEY = "materials-editor-folded";
const folded = new Set<string>();

function storage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

function load() {
  const s = storage();
  if (!s) return;
  try {
    const raw = s.getItem(KEY);
    if (!raw) return;
    const arr: unknown = JSON.parse(raw);
    if (Array.isArray(arr)) for (const v of arr) if (typeof v === "string") folded.add(v);
  } catch { /* broken storage is ignored */ }
}

load();

export function isFolded(title: string): boolean { return folded.has(title); }

export function toggleFolded(title: string): boolean {
  const on = !folded.has(title);
  if (on) folded.add(title); else folded.delete(title);
  try { storage()?.setItem(KEY, JSON.stringify([...folded])); } catch { /* ignore */ }
  return on;
}

export function reloadFolded(): void { folded.clear(); load(); }
