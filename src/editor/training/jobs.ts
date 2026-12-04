import type { BenchKind, ClientJob, DataNeed, JobNeed, MeasureNeed, VoiceLine } from "../../core/types";
import { BENCH_KINDS } from "../../core/types";
import type { Editor } from "../types";
import { numInput, row, selectInput, textInput } from "../panels/index";
import { MEASURES } from "../../training/measures";
import { SELECTION, selectionDef } from "../../training/selection";
import { MATERIALS } from "../../sim/materials";
import { needsText } from "../../notebook/rows";
import { usedBy } from "./refs";

// Inspector fields for client jobs, voice lines and the induction (P10,
// jobs role). Every change goes through editor.doc (one undo step).

// ---- pure logic ----

export function newMeasureNeed(kind: BenchKind, measure: string, op: ">=" | "<=", value: number): MeasureNeed {
  return { kind, measure, op, value };
}

export function isMeasureNeed(n: JobNeed): n is MeasureNeed {
  return "kind" in n;
}

/** A need of the given field, with a sane default value. */
export function newDataNeed(field: string): DataNeed {
  const def = selectionDef(field);
  if (!def) return { data: field, op: "<=", value: 0 };
  if (def.values) return { data: field, op: "is", value: def.values[0]! };
  return { data: field, op: "<=", value: 0 };
}

/** Move a data need onto a different field, keeping what fits. */
export function switchDataNeedField(need: DataNeed, field: string): DataNeed {
  const def = selectionDef(field);
  if (!def) return newDataNeed(field);
  if (def.values) {
    // Word field: keep any currently chosen words that are still allowed.
    const chosen = Array.isArray(need.value) ? need.value : [need.value];
    const kept = chosen.filter((w): w is string => typeof w === "string" && def.values!.includes(w));
    return { data: field, op: "is", value: kept.length ? (kept.length === 1 ? kept[0]! : kept) : def.values[0]! };
  }
  // Number field: keep the op and value if it was a number.
  const v = typeof need.value === "number" ? need.value : 0;
  const op = need.op === "is" ? "<=" : need.op;
  return { data: field, op, value: v };
}

/** Induction order move: index 0 is played first. dir -1 = earlier. */
export function inductionMove(order: string[], id: string, dir: -1 | 1): string[] {
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return order.slice();
  const next = order.slice();
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

// ---- UI helpers ----

function areaInput(value: string, onCommit: (v: string) => void) {
  const el = document.createElement("textarea");
  el.className = "ed-area";
  el.value = value;
  el.addEventListener("change", () => onCommit(el.value.trim()));
  return el;
}

function moveButtons(list: string[], i: number, onChange: (next: string[]) => void) {
  const host = document.createElement("span");
  host.className = "ed-row-buttons";
  const up = document.createElement("button");
  up.textContent = "up";
  up.disabled = i === 0;
  up.addEventListener("click", () => onChange(inductionMove(list, list[i]!, -1)));
  const down = document.createElement("button");
  down.textContent = "down";
  down.disabled = i === list.length - 1;
  down.addEventListener("click", () => onChange(inductionMove(list, list[i]!, 1)));
  host.append(up, down);
  return host;
}

function plainNote(text: string) {
  const d = document.createElement("div");
  d.className = "ed-empty";
  d.textContent = text;
  return d;
}

// ---- fields ----

export function jobFields(host: HTMLElement, e: ClientJob, editor: Editor) {
  const ref = { kind: "job" as const, id: e.id };
  const f = editor.facility;
  const itemIds = (f.checklist ?? []).map((i) => i.id);
  const lineIds = (f.lines ?? []).map((l) => l.id);
  const materialNames = MATERIALS.map((m) => m.name);
  const change = (p: Partial<ClientJob>) => editor.doc.change(ref, p);

  row(host, "title", textInput(e.title, (v) => change({ title: v })));
  row(host, "brief", areaInput(e.brief, (v) => change({ brief: v })));

  // requires: items
  const reqHost = document.createElement("div");
  reqHost.className = "ed-requires";
  for (const id of e.requires ?? []) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "ed-requires-chip";
    chip.textContent = id;
    chip.title = "Remove";
    chip.addEventListener("click", () => change({ requires: (e.requires ?? []).filter((r) => r !== id) }));
    reqHost.append(chip);
  }
  const reqSelect = selectInput(["add...", ...itemIds.filter((i) => !(e.requires ?? []).includes(i))], "add...", (v) => {
    if (v !== "add...") change({ requires: [...(e.requires ?? []), v] });
  });
  reqHost.append(reqSelect);
  row(host, "requires", reqHost);

  // candidates (ordered)
  const candHost = document.createElement("div");
  candHost.className = "ed-list";
  (e.candidates ?? []).forEach((id, i) => {
    const line = document.createElement("div");
    line.className = "ed-list-row";
    const name = document.createElement("span");
    name.textContent = id;
    const rm = document.createElement("button");
    rm.textContent = "remove";
    rm.addEventListener("click", () => change({ candidates: e.candidates.filter((c) => c !== id) }));
    line.append(name, moveButtons(e.candidates, i, (next) => change({ candidates: next })), rm);
    candHost.append(line);
  });
  const candAdd = selectInput(["add...", ...materialNames.filter((n) => !(e.candidates ?? []).includes(n))], "add...", (v) => {
    if (v !== "add...") change({ candidates: [...(e.candidates ?? []), v] });
  });
  candHost.append(candAdd);
  row(host, "candidates", candHost);

  // pass / fail lines
  row(host, "pass line", selectInput(["(none)", ...lineIds], e.passLine ?? "(none)", (v) => change({ passLine: v === "(none)" ? undefined : v })));
  row(host, "fail line", selectInput(["(none)", ...lineIds], e.failLine ?? "(none)", (v) => change({ failLine: v === "(none)" ? undefined : v })));

  // needs
  const needsHost = document.createElement("div");
  needsHost.className = "ed-list";
  (e.needs ?? []).forEach((need, i) => {
    needsHost.append(needRow(need, i, e.needs, change));
  });
  const addWrap = document.createElement("div");
  addWrap.className = "ed-row-buttons";
  const addMeasure = document.createElement("button");
  addMeasure.textContent = "+ measure need";
  addMeasure.addEventListener("click", () => {
    const kind = "tensile" as BenchKind;
    change({ needs: [...e.needs, newMeasureNeed(kind, MEASURES.tensile![0]!.id, ">=", 0)] });
  });
  const addData = document.createElement("button");
  addData.textContent = "+ data need";
  addData.addEventListener("click", () => change({ needs: [...e.needs, newDataNeed("cost")] }));
  addWrap.append(addMeasure, addData);
  needsHost.append(addWrap);
  row(host, "needs", needsHost);
}

function needRow(need: JobNeed, i: number, needs: JobNeed[], change: (p: Partial<ClientJob>) => void) {
  const wrap = document.createElement("div");
  wrap.className = "ed-list-row ed-need";
  const isData = !isMeasureNeed(need);
  const toggle = document.createElement("button");
  toggle.textContent = isData ? "data" : "measure";
  toggle.title = "Switch need kind";
  toggle.addEventListener("click", () => {
    const next = isData
      ? newMeasureNeed("tensile", MEASURES.tensile![0]!.id, ">=", 0)
      : newDataNeed("cost");
    const list = needs.slice(); list[i] = next;
    change({ needs: list });
  });
  wrap.append(toggle);

  const fields = document.createElement("span");
  fields.className = "ed-need-fields";
  const set = (next: JobNeed) => {
    const list = needs.slice(); list[i] = next;
    change({ needs: list });
  };

  if (isMeasureNeed(need)) {
    const kindSel = selectInput([...BENCH_KINDS], need.kind, (v) => {
      const kind = v as BenchKind;
      const measures = MEASURES[kind] ?? [];
      set({ kind, measure: measures[0]?.id ?? "", op: need.op, value: need.value });
    });
    const kind = need.kind;
    const measures = MEASURES[kind] ?? [];
    const measureSel = selectInput(measures.map((m) => m.id), measures.some((m) => m.id === need.measure) ? need.measure : (measures[0]?.id ?? ""), (v) => set({ kind, measure: v, op: need.op, value: need.value }));
    const opSel = selectInput([">=", "<="], need.op, (v) => set({ kind, measure: need.measure, op: v as ">=" | "<=", value: need.value }));
    const unit = measures.find((m) => m.id === need.measure)?.unit;
    const value = numInput(need.value, 1, (n) => set({ kind, measure: need.measure, op: need.op, value: n }));
    value.title = unit ?? "";
    fields.append(kindSel, measureSel, opSel, value);
  } else {
    const d = need as DataNeed;
    const def = selectionDef(d.data);
    const fieldSel = selectInput(SELECTION.map((s) => s.id), d.data, (v) => set(switchDataNeedField(d, v)));
    fields.append(fieldSel);
    if (def?.values) {
      const chosen = Array.isArray(d.value) ? d.value : [d.value];
      for (const w of def.values) {
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = chosen.includes(w);
        cb.addEventListener("change", () => {
          const next = cb.checked ? [...chosen.filter((x) => x !== w), w] : chosen.filter((x) => x !== w);
          const kept = def.values!.filter((x) => next.includes(x));
          set({ data: d.data, op: "is", value: kept.length === 1 ? kept[0]! : kept });
        });
        const word = document.createElement("label");
        word.className = "ed-word";
        word.append(cb, w);
        fields.append(word);
      }
    } else {
      const opSel = selectInput([">=", "<="], d.op === "is" ? "<=" : d.op, (v) => set({ data: d.data, op: v as ">=" | "<=", value: typeof d.value === "number" ? d.value : 0 }));
      const unit = def?.unit;
      const value = numInput(typeof d.value === "number" ? d.value : 0, 0.1, (n) => set({ data: d.data, op: (d.op === "is" ? "<=" : d.op) as ">=" | "<=", value: n }));
      value.title = unit ?? "";
      fields.append(opSel, value);
    }
  }
  const sentence = plainNote(needsText(need));
  sentence.className = "ed-empty ed-need-text";
  wrap.append(fields, sentence);
  const rm = document.createElement("button");
  rm.textContent = "remove";
  rm.addEventListener("click", () => change({ needs: needs.filter((_, j) => j !== i) }));
  wrap.append(rm);
  return wrap;
}

export function lineFields(host: HTMLElement, e: VoiceLine, editor: Editor) {
  const ref = { kind: "line" as const, id: e.id };
  const f = editor.facility;
  row(host, "speaker", textInput(e.speaker ?? "", (v) => editor.doc.change(ref, { speaker: v || undefined })));
  row(host, "text", areaInput(e.text, (v) => editor.doc.change(ref, { text: v })));
  row(host, "audio file", textInput(e.audio ?? "", (v) => editor.doc.change(ref, { audio: v || undefined })));
  const play = document.createElement("button");
  play.textContent = "Play";
  const status = plainNote("");
  status.className = "ed-empty";
  play.addEventListener("click", () => {
    if (!e.audio) { status.textContent = "no file"; return; }
    const audio = new Audio(e.audio);
    audio.addEventListener("error", () => { status.textContent = "no file"; }, { once: true });
    audio.addEventListener("canplaythrough", () => { status.textContent = ""; }, { once: true });
    audio.play().catch(() => { status.textContent = "no file"; });
    status.textContent = "loading...";
  });
  const playWrap = document.createElement("div");
  playWrap.className = "ed-row-buttons";
  playWrap.append(play);
  row(host, "audio", playWrap);
  host.append(status);
  const used = usedBy(f, "line", e.id);
  host.append(plainNote(used.length ? `Used by: ${used.join(", ")}` : "Used nowhere."));
}

/** The lines played, in order, when the room first loads. */
export function inductionFields(host: HTMLElement, editor: Editor) {
  const f = editor.facility;
  const ref = { kind: "training" as const, id: "training" };
  const order = f.induction ?? [];
  const list = document.createElement("div");
  list.className = "ed-list";
  order.forEach((id, i) => {
    const line = document.createElement("div");
    line.className = "ed-list-row";
    const name = document.createElement("span");
    name.textContent = id;
    const rm = document.createElement("button");
    rm.textContent = "remove";
    rm.addEventListener("click", () => editor.doc.change(ref, { induction: order.filter((x) => x !== id) }));
    line.append(name, moveButtons(order, i, (next) => editor.doc.change(ref, { induction: next })), rm);
    list.append(line);
  });
  const available = (f.lines ?? []).map((l) => l.id).filter((id) => !order.includes(id));
  const addSelect = selectInput(["add...", ...available], "add...", (v) => {
    if (v !== "add...") editor.doc.change(ref, { induction: [...order, v] });
  });
  list.append(addSelect);
  row(host, "induction", list);
}
