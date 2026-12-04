// Problems panel: runs the game validator and pairs each message with the id
// it names, so a row click selects the offending entry (port of DART's
// problems.ts).
import { validateFacility } from "../../level/validate";
import type { Facility } from "../../core/types";
import { modelError, modelReady, modelReport } from "../../model/index";
import { modelProblem } from "./model";

export interface Problem { text: string; severity: "error" | "warning"; id: string | null; ref: { kind: string; id: string } | null }

/** The first known id in a message (longest first, ids must not run on). */
export function namedId(text: string, ids: string[]): string | null {
  const sorted = [...ids].sort((a, b) => b.length - a.length);
  for (const id of sorted) {
    const at = text.indexOf(id);
    if (at < 0) continue;
    const after = text[at + id.length];
    if (after !== undefined && /[0-9A-Za-z_-]/.test(after)) continue;
    return id;
  }
  return null;
}

const LIST_KEY: Record<string, keyof Facility> = {
  shell: "shell", prim: "prims", bench: "benches", door: "doors", light: "lights",
};

/** Every message, with the entry ref it points at (start for player start). */
export function problemsFor(f: Facility): Problem[] {
  const ids: string[] = [];
  for (const key of Object.keys(LIST_KEY)) {
    const list = (f as unknown as Record<string, { id: string }[] | undefined>)[key];
    if (list) ids.push(...list.map((e) => e.id));
  }
  const findRef = (id: string): { kind: string; id: string } | null => {
    for (const [kind, key] of Object.entries(LIST_KEY)) {
      const list = (f as unknown as Record<string, { id: string }[] | undefined>)[key];
      if (list?.some((e) => e.id === id)) return { kind, id };
    }
    return null;
  };
  const out: Problem[] = validateFacility(f).map((text) => {
    let id: string | null = null;
    let ref: Problem["ref"] = null;
    if (/^player start/.test(text)) {
      id = "start"; ref = { kind: "start", id: "start" };
    } else {
      id = namedId(text, ids);
      ref = id ? findRef(id) : null;
    }
    return { text, severity: "error", id, ref };
  });
  for (const m of f.models ?? []) {
    const error = modelError(m.file);
    const src = modelReady(m.file);
    const size = src ? modelReport(src, m).size : null;
    const p = modelProblem({ id: m.id, error, size });
    if (p) out.push({ text: p.text, severity: p.severity, id: m.id, ref: { kind: "model", id: m.id } });
  }
  return out;
}

export function problemsLabel(problems: Problem[]): string {
  if (!problems.length) return "Problems";
  return `Problems ${problems.length}`;
}
