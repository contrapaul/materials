import type { ChecklistItem, Facility, PassCondition, Station, BenchKind } from "../../core/types";
import type { Editor } from "../types";
import { usedBy } from "./refs";
import { MEASURES } from "../../training/measures";
import { goalText } from "../../training/engine";
import { MATERIALS } from "../../sim/materials";
import { button, emptyNote, numInput, row, selectInput } from "../panels/index";

const MATERIAL_NAMES = MATERIALS.map((m) => m.name);

// Pure parts (tested headless) ------------------------------------------------

/** Does `fromId` require `targetId`, directly or transitively? */
export function requiresTransitive(f: Facility, fromId: string, targetId: string): boolean {
  const seen = new Set<string>();
  const stack = [fromId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === targetId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const item = (f.checklist ?? []).find((i) => i.id === id);
    for (const r of item?.requires ?? []) stack.push(r);
  }
  return false;
}

/** Item ids a new requires entry may name: free of loops. */
export function allowedRequires(f: Facility, itemId: string): string[] {
  return (f.checklist ?? []).map((i) => i.id)
    .filter((id) => id !== itemId && !requiresTransitive(f, id, itemId));
}

/** Every station with the item id that already holds it (undefined if none). */
export function stationsWithUsage(f: Facility): { id: string; inItem: string | undefined }[] {
  const used = new Map<string, string>();
  for (const i of f.checklist ?? []) for (const s of i.stations) if (!used.has(s)) used.set(s, i.id);
  return (f.stations ?? []).map((s) => ({ id: s.id, inItem: used.get(s.id) }));
}

/** Change the pass condition's type, keeping what still fits. */
export function setPassType(cond: PassCondition, type: PassCondition["type"], fallbackMeasure: string): PassCondition {
  if (type === "run") return { type: "run", subject: cond.type === "rank" ? undefined : cond.subject, count: cond.type === "run" ? (cond.count ?? 1) : 1 };
  if (type === "answer") {
    return {
      type: "answer",
      measure: cond.type === "answer" || cond.type === "rank" ? cond.measure : fallbackMeasure,
      subject: cond.type === "rank" ? "" : cond.subject ?? "",
      tolerance: cond.type === "answer" ? cond.tolerance : 0.2,
    };
  }
  return {
    type: "rank",
    measure: cond.type === "answer" || cond.type === "rank" ? cond.measure : fallbackMeasure,
    subjects: cond.type === "rank" ? [...cond.subjects] : [],
  };
}

/** Warning line when the condition's measure is not in the bench's kind. */
export function passWarning(kind: BenchKind | undefined, cond: PassCondition): string | null {
  if (!kind) return "Bench not found.";
  if (cond.type === "run") return null;
  if (!MEASURES[kind].some((m) => m.id === cond.measure)) return `No "${cond.measure}" measure on a ${kind} bench.`;
  return null;
}

function move(list: string[], i: number, delta: number): string[] {
  const j = i + delta;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

// UI --------------------------------------------------------------------------

function textArea(value: string, onCommit: (v: string) => void) {
  const el = document.createElement("textarea");
  el.value = value;
  el.rows = 3;
  el.addEventListener("change", () => onCommit(el.value.trim()));
  return el;
}

function orderedRow(host: HTMLElement, label: string, ids: string[], onChange: (ids: string[]) => void, removeable = true) {
  const box = document.createElement("div");
  box.className = "ed-ordered";
  const list = document.createElement("div");
  list.className = "ed-ordered-list";
  ids.forEach((id, i) => {
    const itemRow = document.createElement("div");
    itemRow.className = "ed-ordered-row";
    const name = document.createElement("span");
    name.className = "ed-ordered-name";
    name.textContent = id;
    itemRow.append(name);
    const up = button("up", () => onChange(move(ids, i, -1)));
    const down = button("down", () => onChange(move(ids, i, 1)));
    if (i === 0) up.disabled = true;
    if (i === ids.length - 1) down.disabled = true;
    itemRow.append(up, down);
    if (removeable) itemRow.append(button("remove", () => onChange(ids.filter((_, k) => k !== i))));
    list.append(itemRow);
  });
  const addWrap = document.createElement("div");
  addWrap.className = "ed-ordered-add";
  const addLabel = document.createElement("span");
  addLabel.className = "ed-hint";
  addLabel.textContent = label;
  addWrap.append(addLabel, list);
  box.append(addWrap);
  host.append(box);
  return addWrap;
}

function usedByRow(host: HTMLElement, text: string[]) {
  if (!text.length) host.append(emptyNote("Used by nothing."));
  else host.append(emptyNote(`Used by: ${text.join(", ")}`));
}

export function itemFields(host: HTMLElement, e: ChecklistItem, editor: Editor) {
  const ref = { kind: "item" as const, id: e.id };
  const f = editor.facility;
  row(host, "title", textArea(e.title, (v) => editor.doc.change(ref, { title: v })));

  // Stations: ordered list + add picker of stations not in any item.
  const stRow = document.createElement("div");
  row(host, "stations", stRow);
  const addWrap = orderedRow(stRow, "stations", e.stations, (ids) => editor.doc.change(ref, { stations: ids }));
  const usage = stationsWithUsage(f);
  const free = usage.filter((u) => !u.inItem);
  const taken = usage.filter((u) => u.inItem && u.inItem !== e.id);
  const add = document.createElement("select");
  add.className = "ed-add";
  const none = document.createElement("option"); none.value = ""; none.textContent = "(pick a station)";
  add.append(none);
  for (const u of free) { const o = document.createElement("option"); o.value = u.id; o.textContent = u.id; add.append(o); }
  for (const u of taken) { const o = document.createElement("option"); o.value = ""; o.disabled = true; o.textContent = `${u.id} (in ${u.inItem})`; add.append(o); }
  add.addEventListener("change", () => {
    if (add.value) editor.doc.change(ref, { stations: [...e.stations, add.value] });
  });
  addWrap.append(add);

  // Requires: never itself or a loop.
  const allowed = allowedRequires(f, e.id);
  const reqRow = document.createElement("div");
  row(host, "requires", reqRow);
  const reqList = document.createElement("div");
  reqList.className = "ed-chips";
  for (const id of e.requires ?? []) {
    const chip = document.createElement("button");
    chip.type = "button"; chip.className = "ed-requires-chip"; chip.textContent = id; chip.title = "Remove";
    chip.addEventListener("click", () => editor.doc.change(ref, { requires: (e.requires ?? []).filter((r) => r !== id) }));
    reqList.append(chip);
  }
  const reqAdd = document.createElement("select");
  const reqNone = document.createElement("option"); reqNone.value = ""; reqNone.textContent = "(add item)";
  reqAdd.append(reqNone);
  for (const id of allowed) { const o = document.createElement("option"); o.value = id; o.textContent = id; reqAdd.append(o); }
  reqAdd.addEventListener("change", () => {
    if (reqAdd.value && !(e.requires ?? []).includes(reqAdd.value)) editor.doc.change(ref, { requires: [...(e.requires ?? []), reqAdd.value] });
  });
  reqRow.append(reqList, reqAdd);

  // Done line.
  const lineIds = (f.lines ?? []).map((l) => l.id);
  row(host, "done line", selectInput(["(none)", ...lineIds], e.doneLine ?? "(none)", (v) => editor.doc.change(ref, { doneLine: v === "(none)" ? undefined : v })));

  usedByRow(host, usedBy(f, "item", e.id));
}

export function stationFields(host: HTMLElement, e: Station, editor: Editor) {
  const ref = { kind: "station" as const, id: e.id };
  const f = editor.facility;
  const bench = f.benches.find((b) => b.id === e.bench);
  const benchKind = bench?.kind;

  // Bench: select, showing id and kind.
  const benchSelect = document.createElement("select");
  for (const b of f.benches) {
    const o = document.createElement("option"); o.value = b.id; o.textContent = `${b.id} (${b.kind})`;
    benchSelect.append(o);
  }
  benchSelect.value = e.bench;
  benchSelect.addEventListener("change", () => {
    // Keep the condition; the warning line shows if the measure doesn't fit.
    editor.doc.change(ref, { bench: benchSelect.value });
  });
  row(host, "bench", benchSelect);

  row(host, "task", textArea(e.task, (v) => editor.doc.change(ref, { task: v })));

  const lineIds = (f.lines ?? []).map((l) => l.id);
  row(host, "start line", selectInput(["(none)", ...lineIds], e.startLine ?? "(none)", (v) => editor.doc.change(ref, { startLine: v === "(none)" ? undefined : v })));
  row(host, "pass line", selectInput(["(none)", ...lineIds], e.passLine ?? "(none)", (v) => editor.doc.change(ref, { passLine: v === "(none)" ? undefined : v })));

  buildCondition(host, e, editor, benchKind);

  const warn = passWarning(benchKind, e.pass);
  if (warn) host.append(emptyNote(warn));
  host.append(emptyNote(`Goal: ${goalText(e, benchKind)}`));

  usedByRow(host, usedBy(f, "station", e.id));
}

function buildCondition(host: HTMLElement, e: Station, editor: Editor, benchKind: BenchKind | undefined) {
  const ref = { kind: "station" as const, id: e.id };
  const setPass = (p: PassCondition) => editor.doc.change(ref, { pass: p });
  const cond = e.pass;
  const measures = benchKind ? MEASURES[benchKind] : [];
  const fallback = measures[0]?.id ?? "";

  const typeSelect = document.createElement("select");
  for (const t of ["run", "answer", "rank"]) { const o = document.createElement("option"); o.value = t; o.textContent = t; typeSelect.append(o); }
  typeSelect.value = cond.type;
  typeSelect.addEventListener("change", () => setPass(setPassType(cond, typeSelect.value as PassCondition["type"], fallback)));
  row(host, "pass type", typeSelect);

  const measureSelect = (current: string) => {
    const sel = document.createElement("select");
    const list = measures.length ? measures : [{ id: current, label: current, unit: "" }];
    for (const m of list) { const o = document.createElement("option"); o.value = m.id; o.textContent = `${m.label} (${m.unit})`; sel.append(o); }
    sel.value = measures.some((m) => m.id === current) ? current : fallback;
    return sel;
  };
  const materialSelect = (current: string, allowEmpty: boolean) => {
    const sel = document.createElement("select");
    if (allowEmpty) { const o = document.createElement("option"); o.value = ""; o.textContent = current ? "(any)" : "(pick a subject)"; sel.append(o); }
    for (const n of MATERIAL_NAMES) { const o = document.createElement("option"); o.value = n; o.textContent = n; sel.append(o); }
    sel.value = current;
    return sel;
  };

  if (cond.type === "run") {
    const subjectSelect = materialSelect(cond.subject ?? "", true);
    subjectSelect.addEventListener("change", () => setPass({ type: "run", subject: subjectSelect.value || undefined, count: cond.count ?? 1 }));
    row(host, "subject", subjectSelect);
    row(host, "count", numInput(cond.count ?? 1, 1, (n) => setPass({ type: "run", subject: cond.subject, count: Math.max(1, Math.round(n)) })));
    return;
  }
  if (cond.type === "answer") {
    const mSel = measureSelect(cond.measure);
    mSel.addEventListener("change", () => setPass({ ...cond, measure: mSel.value }));
    row(host, "measure", mSel);
    const subjectSelect = materialSelect(cond.subject, false);
    subjectSelect.addEventListener("change", () => setPass({ ...cond, subject: subjectSelect.value }));
    row(host, "subject", subjectSelect);
    row(host, "tolerance (%)", numInput(Math.round(cond.tolerance * 100), 1, (n) => setPass({ ...cond, tolerance: Math.max(0, n / 100) })));
    return;
  }
  const mSel = measureSelect(cond.measure);
  mSel.addEventListener("change", () => setPass({ ...cond, measure: mSel.value }));
  row(host, "measure", mSel);
  const subjRow = document.createElement("div");
  row(host, "subjects", subjRow);
  const addWrap = orderedRow(subjRow, "add subject:", cond.subjects, (subjects) => setPass({ ...cond, subjects }));
  const subjAdd = document.createElement("select");
  const none = document.createElement("option"); none.value = ""; none.textContent = "(pick a subject)";
  subjAdd.append(none);
  for (const n of MATERIAL_NAMES.filter((n) => !cond.subjects.includes(n))) { const o = document.createElement("option"); o.value = n; o.textContent = n; subjAdd.append(o); }
  subjAdd.addEventListener("change", () => { if (subjAdd.value) setPass({ ...cond, subjects: [...cond.subjects, subjAdd.value] }); });
  addWrap.append(subjAdd);
}
