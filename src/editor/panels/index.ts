import "./panels.css";
import type { Editor, EntryRef, EntryKind } from "../types";
import { BENCH_KINDS, type Facility, type Vec3 } from "../../core/types";
import voxelData from "../../../data/voxels.json";
import surfacesData from "../../../data/surfaces.json";
import { groupOutliner } from "./outliner";
import { problemsFor, problemsLabel } from "./problems";
import { isFolded, toggleFolded } from "./fold";
import { degToRad, radToDeg, round3 } from "./fields";
import { UNITS, unitsScale, unitsValue } from "./model";
import { TRAINING_KINDS, isTrainingKind, newTrainingEntry } from "../training/refs";
import { itemFields, stationFields } from "../training/steps";
import { inductionFields, jobFields, lineFields } from "../training/jobs";
import { createFlowView } from "../training/flow";
import { modelError, modelReady, modelReport, MODEL_FORMATS, registerModel } from "../../model/index";

export interface PanelRoots { bar: HTMLElement; left: HTMLElement; right: HTMLElement }

const SURFACE_NAMES = Object.keys((surfacesData as { surfaces: Record<string, unknown> }).surfaces);
const MATERIAL_NAMES = (voxelData as { materials: { name: string }[] }).materials.map((m) => m.name);
const LIST_KINDS = new Set<EntryKind>(["shell", "prim", "bench", "door", "light", "model", ...TRAINING_KINDS]);

export function createPanels(editor: Editor, roots: PanelRoots) {
  const bar = roots.bar, left = roots.left, right = roots.right;

  // Top bar: undo, redo, room name, problems count.
  const undo = button("Undo", () => editor.doc.undo());
  const redo = button("Redo", () => editor.doc.redo());
  const nameInput = document.createElement("input");
  nameInput.className = "ed-name";
  nameInput.type = "text";
  nameInput.title = "Room name";
  nameInput.addEventListener("change", () => {
    const v = nameInput.value.trim();
    if (v) editor.doc.change({ kind: "meta", id: "meta" }, { name: v });
  });
  const problemCount = button("Problems", () => {});
  problemCount.className = "ed-problems-count";
  bar.prepend(undo, redo, nameInput, problemCount);
  // P10: the whole training sequence at a glance (src/editor/training/flow.ts).
  const flow = createFlowView(editor, document.body);
  const flowButton = button("Sequence", () => flow.toggle());
  bar.insertBefore(flowButton, problemCount.nextSibling);

  // Left: palette + outliner.
  const palette = document.createElement("div");
  palette.className = "ed-palette";
  const hint = document.createElement("div");
  hint.className = "ed-hint";
  const outliner = document.createElement("div");
  outliner.className = "ed-outliner";
  left.append(palette, hint, outliner);

  // Right: inspector + problems.
  const inspector = document.createElement("div");
  inspector.className = "ed-inspector";
  const problems = document.createElement("div");
  problems.className = "ed-problems";
  right.append(inspector, problems);

  function draw() {
    nameInput.value = editor.facility.meta.name;
    undo.disabled = !editor.doc.canUndo;
    redo.disabled = !editor.doc.canRedo;
    renderPalette();
    renderOutliner();
    renderInspector();
    renderProblems();
  }

  function renderPalette() {
    palette.replaceChildren(
      button("Select", () => editor.setTool(null)),
      ...editor.tools.map((t) => button(t.label, () => editor.setTool(t.id))),
    );
    const buttons = palette.querySelectorAll("button");
    buttons[0]!.classList.toggle("armed", editor.tool === null);
    editor.tools.forEach((t, i) => buttons[i + 1]!.classList.toggle("armed", editor.tool?.id === t.id));
    hint.textContent = editor.tool?.hint ?? "";
  }

  function renderOutliner() {
    outliner.replaceChildren();
    const sel = new Set(editor.selection.map((r) => `${r.kind}:${r.id}`));
    for (const group of groupOutliner(editor.facility)) {
      const head = document.createElement("button");
      head.className = "ed-group";
      head.textContent = `${isFolded(group.title) ? "\u25b8" : "\u25be"} ${group.title}`;
      head.addEventListener("click", () => { toggleFolded(group.title); renderOutliner(); });
      outliner.append(head);
      if (group.title === "Models") {
        const add = document.createElement("button");
        add.className = "ed-row ed-add-model";
        add.textContent = "+ Add model";
        add.addEventListener("click", () => pickModelFile());
        outliner.append(add);
      }
      const kind = group.kind;
      if (kind && isTrainingKind(kind)) {
        const add = document.createElement("button");
        add.className = "ed-row ed-add-model";
        add.textContent = `+ Add ${group.title === "Checklist" ? "item" : kind}`;
        add.addEventListener("click", () => {
          const ref = editor.doc.add(kind, newTrainingEntry(kind, editor.doc.nextId(kind), editor.facility) as never);
          editor.select([ref]);
        });
        outliner.append(add);
      }
      if (isFolded(group.title)) continue;
      for (const ref of group.rows) {
        const row = document.createElement("button");
        row.className = "ed-row";
        row.textContent = ref.id === ref.kind ? ref.kind : ref.id;
        row.classList.toggle("selected", sel.has(`${ref.kind}:${ref.id}`));
        row.addEventListener("click", () => {
          if (isFolded(group.title)) toggleFolded(group.title);
          editor.select([ref]);
        });
        outliner.append(row);
      }
    }
  }

  function renderInspector() {
    inspector.replaceChildren();
    const sel = editor.selection[0];
    if (!sel) { inspector.append(emptyNote("Nothing selected.")); return; }
    const f = editor.facility;
    const itemIds = (f.checklist ?? []).map((i) => i.id);
    // P10: every listed entry can be renamed; references follow.
    if (LIST_KINDS.has(sel.kind)) row(inspector, "id", textInput(sel.id, (v) => { if (editor.doc.rename(sel, v)) editor.select([{ kind: sel.kind, id: v.trim() }]); }));
    switch (sel.kind) {
      case "shell": { const e = f.shell.find((b) => b.id === sel.id); if (e) shellFields(inspector, e, (p) => editor.doc.change(sel, p)); break; }
      case "prim": { const e = (f.prims ?? []).find((p) => p.id === sel.id); if (e) primFields(inspector, e, (p) => editor.doc.change(sel, p)); break; }
      case "bench": { const e = f.benches.find((b) => b.id === sel.id); if (e) benchFields(inspector, e, (p) => editor.doc.change(sel, p), itemIds); break; }
      case "door": { const e = (f.doors ?? []).find((d) => d.id === sel.id); if (e) doorFields(inspector, e, (p) => editor.doc.change(sel, p), itemIds); break; }
      case "item": { const e = (f.checklist ?? []).find((x) => x.id === sel.id); if (e) itemFields(inspector, e, editor); break; }
      case "station": { const e = (f.stations ?? []).find((x) => x.id === sel.id); if (e) stationFields(inspector, e, editor); break; }
      case "job": { const e = (f.jobs ?? []).find((x) => x.id === sel.id); if (e) jobFields(inspector, e, editor); break; }
      case "line": { const e = (f.lines ?? []).find((x) => x.id === sel.id); if (e) lineFields(inspector, e, editor); break; }
      case "training": inductionFields(inspector, editor); break;
      case "light": { const e = (f.lights ?? []).find((l) => l.id === sel.id); if (e) lightFields(inspector, e, (p) => editor.doc.change(sel, p)); break; }
      case "start": startFields(inspector, f, (p) => editor.doc.change(sel, p)); break;
      case "lighting": lightingFields(inspector, f, (p) => editor.doc.change(sel, p)); break;
      case "meta": metaFields(inspector, f, (p) => editor.doc.change(sel, p)); break;
      case "voxels": voxelFields(inspector, f); break;
      case "model": { const e = (f.models ?? []).find((m) => m.id === sel.id); if (e) modelFields(inspector, e, (p) => editor.doc.change(sel, p)); break; }
    }
  }

  function renderProblems() {
    const list = problemsFor(editor.facility);
    problemCount.textContent = problemsLabel(list);
    problemCount.title = String(list.length);
    problems.replaceChildren();
    for (const p of list) {
      const row = document.createElement("button");
      row.className = `ed-problem ${p.severity}`;
      row.textContent = p.text;
      row.addEventListener("click", () => { if (p.ref) editor.select([p.ref as EntryRef]); });
      problems.append(row);
    }
  }

  async function pickModelFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = MODEL_FORMATS.map((e) => `.${e}`).join(",");
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      const bytes = await file.arrayBuffer();
      const path = `models/${file.name}`;
      try {
        await registerModel(path, bytes);
      } catch (e) {
        window.alert(`Could not read ${file.name}: ${(e as Error).message}`);
        return;
      }
      const f = editor.facility;
      const m = { id: "", file: path, pos: [0, 0, 0] as [number, number, number], scale: 1, upAxis: "y" as const, collide: true };
      // The model role's suggestScale is not on main yet; 1 = metres until then.
      m.id = editor.doc.nextId("model");
      const ref = editor.doc.add("model", m);
      editor.select([ref]);
      void f;
    });
    input.click();
  }

  function deleteSelection() {
    if (!editor.selection.length) return;
    const list = editor.selection.filter((r) => LIST_KINDS.has(r.kind));
    if (list.length) editor.doc.remove(list);
  }

  function duplicateSelection() {
    const list = editor.selection.filter((r) => LIST_KINDS.has(r.kind));
    if (!list.length) return;
    const newRefs = editor.doc.duplicate(list);
    editor.select(newRefs);
  }

  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); editor.doc.undo(); return; }
    if (mod && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) { e.preventDefault(); editor.doc.redo(); return; }
    if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); duplicateSelection(); return; }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelection(); return; }
    if (e.key === "Escape") {
      if (editor.tool) editor.setTool(null);
      else editor.select([]);
    }
  }
  window.addEventListener("keydown", onKey);

  editor.on("change", draw);
  editor.on("select", draw);
  editor.on("tool", draw);
  draw();
}

export function button(label: string, fn: () => void) {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", fn);
  return b;
}

export function emptyNote(text: string) {
  const d = document.createElement("div");
  d.className = "ed-empty";
  d.textContent = text;
  return d;
}

export function row(host: HTMLElement, label: string, control: HTMLElement) {
  const r = document.createElement("label");
  r.className = "ed-field";
  const l = document.createElement("span");
  l.className = "ed-field-label";
  l.textContent = label;
  r.append(l, control);
  host.append(r);
}

export function numInput(value: number, step: number, onCommit: (n: number) => void) {
  const input = document.createElement("input");
  input.type = "number";
  input.step = String(step);
  input.value = String(round3(value));
  input.addEventListener("change", () => {
    const n = Number(input.value);
    if (Number.isFinite(n)) onCommit(n);
  });
  return input;
}

function vec3Input(value: Vec3, step: number, onCommit: (v: Vec3) => void) {
  const host = document.createElement("div");
  host.className = "ed-vec";
  (["x", "y", "z"] as const).forEach((axis, i) => {
    const input = numInput(value[i]!, step, (n) => {
      const v: Vec3 = [...value] as Vec3;
      v[i] = n;
      onCommit(v);
    });
    input.title = axis;
    host.append(input);
  });
  return host;
}

export function selectInput(options: readonly string[], current: string, onChange: (v: string) => void) {
  const select = document.createElement("select");
  for (const option of options) {
    const el = document.createElement("option");
    el.value = option;
    el.textContent = option;
    select.append(el);
  }
  select.value = current;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function colorInput(value: string, onChange: (v: string) => void) {
  const input = document.createElement("input");
  input.type = "color";
  input.value = value;
  input.addEventListener("change", () => onChange(input.value));
  return input;
}

export function textInput(value: string, onCommit: (v: string) => void) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.addEventListener("change", () => onCommit(input.value.trim()));
  return input;
}

export function checkbox(value: boolean, onChange: (v: boolean) => void) {
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = value;
  input.addEventListener("change", () => onChange(input.checked));
  return input;
}

// ---- per-kind fields. Each commits one change on change.

function shellFields(host: HTMLElement, e: { material: string; pos: Vec3; size: Vec3 }, change: (p: object) => void) {
  row(host, "material", selectInput(MATERIAL_NAMES, e.material, (v) => change({ material: v })));
  row(host, "pos", vec3Input(e.pos, 0.1, (v) => change({ pos: v })));
  row(host, "size", vec3Input(e.size, 0.1, (v) => change({ size: v })));
}

function primFields(host: HTMLElement, e: { shape: string; pos: Vec3; size: Vec3; rot?: Vec3; colour: string; behaviour: string; surface?: string }, change: (p: object) => void) {
  row(host, "shape", selectInput(["box", "cylinder"], e.shape, (v) => change({ shape: v })));
  row(host, "pos", vec3Input(e.pos, 0.1, (v) => change({ pos: v })));
  row(host, "size", vec3Input(e.size, 0.1, (v) => change({ size: v })));
  row(host, "rot (deg)", vec3Input(e.rot ?? [0, 0, 0], 1, (v) => change({ rot: v })));
  row(host, "colour", colorInput(e.colour, (v) => change({ colour: v })));
  row(host, "behaviour", selectInput(["solid", "decor"], e.behaviour, (v) => change({ behaviour: v })));
  row(host, "surface", selectInput(["(none)", ...SURFACE_NAMES], e.surface ?? "(none)", (v) => change({ surface: v === "(none)" ? undefined : v })));
}

function benchFields(host: HTMLElement, e: { kind: string; pos: Vec3; facing: number; reach?: number; requires?: string[]; camera?: { pos: Vec3; target: Vec3; fov?: number } }, change: (p: object) => void, items: string[] = []) {
  row(host, "requires", requiresEditor(e.requires ?? [], (ids) => change({ requires: ids.length ? ids : undefined }), items));
  row(host, "kind", selectInput([...BENCH_KINDS], e.kind, (v) => change({ kind: v })));
  row(host, "pos", vec3Input(e.pos, 0.1, (v) => change({ pos: v })));
  row(host, "facing (deg)", numInput(round3(radToDeg(e.facing)), 1, (n) => change({ facing: degToRad(n) })));
  row(host, "reach", numInput(e.reach ?? 1.5, 0.1, (n) => change({ reach: n })));
  const hasCam = !!e.camera;
  row(host, "camera", checkbox(hasCam, (v) => change({ camera: v ? (e.camera ?? { pos: [e.pos[0], e.pos[1] + 1.4, e.pos[2] + 1.6], target: [e.pos[0], e.pos[1], e.pos[2]] }) : undefined })));
  if (e.camera) {
    row(host, "cam pos", vec3Input(e.camera.pos, 0.1, (v) => change({ camera: { ...e.camera!, pos: v } })));
    row(host, "cam target", vec3Input(e.camera.target, 0.1, (v) => change({ camera: { ...e.camera!, target: v } })));
    row(host, "cam fov", numInput(e.camera.fov ?? 60, 1, (n) => change({ camera: { ...e.camera!, fov: n } })));
  }
}

function doorFields(host: HTMLElement, e: { pos: Vec3; size: Vec3; requires: string[] }, change: (p: object) => void, items: string[] = []) {
  row(host, "pos", vec3Input(e.pos, 0.1, (v) => change({ pos: v })));
  row(host, "size", vec3Input(e.size, 0.1, (v) => change({ size: v })));
  row(host, "requires", requiresEditor(e.requires, (ids) => change({ requires: ids }), items));
}

/** P10: `options` (checklist item ids) fill a pick list under the field. */
export function requiresEditor(requires: string[], onChange: (ids: string[]) => void, options: string[] = []) {
  const host = document.createElement("div");
  host.className = "ed-requires";
  const list = document.createElement("div");
  list.className = "ed-requires-list";
  for (const id of requires) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "ed-requires-chip";
    chip.textContent = id;
    chip.title = "Remove";
    chip.addEventListener("click", () => onChange(requires.filter((r) => r !== id)));
    list.append(chip);
  }
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "Add id...";
  if (options.length) {
    const dl = document.createElement("datalist");
    dl.id = `ed-req-${Math.random().toString(36).slice(2)}`;
    for (const o of options) if (!requires.includes(o)) dl.append(new Option(o));
    input.setAttribute("list", dl.id);
    host.append(dl);
  }
  input.addEventListener("change", () => {
    const v = input.value.trim();
    if (v && !requires.includes(v)) onChange([...requires, v]);
  });
  host.append(list, input);
  return host;
}

function lightFields(host: HTMLElement, e: { kind: string; pos: Vec3; rot?: Vec3; colour: string; intensity: number; range: number; rectSize?: [number, number]; angle?: number; penumbra?: number; castShadow?: boolean }, change: (p: object) => void) {
  row(host, "kind", selectInput(["point", "spot", "rect"], e.kind, (v) => change({ kind: v })));
  row(host, "pos", vec3Input(e.pos, 0.1, (v) => change({ pos: v })));
  row(host, "rot (deg)", vec3Input(e.rot ?? [0, 0, 0], 1, (v) => change({ rot: v })));
  row(host, "colour", colorInput(e.colour, (v) => change({ colour: v })));
  row(host, "intensity", numInput(e.intensity, 0.1, (n) => change({ intensity: n })));
  row(host, "range", numInput(e.range, 0.5, (n) => change({ range: n })));
  if (e.kind === "rect") {
    const rs = e.rectSize ?? [2, 1];
    row(host, "rect size", vec2Input(rs, 0.1, (w, h) => change({ rectSize: [w, h] })));
  }
  if (e.kind === "spot") {
    row(host, "angle", numInput(e.angle ?? 0.5, 0.05, (n) => change({ angle: n })));
    row(host, "penumbra", numInput(e.penumbra ?? 0.4, 0.1, (n) => change({ penumbra: n })));
  }
  row(host, "castShadow", checkbox(!!e.castShadow, (v) => change({ castShadow: v })));
}

function vec2Input(value: [number, number], step: number, onCommit: (w: number, h: number) => void) {
  const host = document.createElement("div");
  host.className = "ed-vec";
  const inputs = value.map((n, i) => {
    const input = numInput(n, step, (v) => {
      const next: [number, number] = [...value] as [number, number];
      next[i] = v;
      onCommit(next[0]!, next[1]!);
    });
    input.title = i === 0 ? "w" : "h";
    host.append(input);
    return input;
  });
  void inputs;
  return host;
}

function startFields(host: HTMLElement, f: Facility, change: (p: object) => void) {
  row(host, "pos", vec3Input(f.playerStart.pos, 0.1, (v) => change({ pos: v })));
  row(host, "yaw (deg)", numInput(round3(radToDeg(f.playerStart.yaw)), 1, (n) => change({ yaw: degToRad(n) })));
}

function lightingFields(host: HTMLElement, f: Facility, change: (p: object) => void) {
  const l = f.lighting;
  if (!l) { host.append(emptyNote("No lighting section.")); return; }
  row(host, "ambient", colorInput(l.ambient, (v) => change({ ambient: v })));
  row(host, "ambientIntensity", numInput(l.ambientIntensity, 0.1, (n) => change({ ambientIntensity: n })));
  row(host, "background", colorInput(l.background, (v) => change({ background: v })));
  row(host, "sun", numInput(l.sun ?? 2.2, 0.1, (n) => change({ sun: n })));
}

function metaFields(host: HTMLElement, f: Facility, change: (p: object) => void) {
  row(host, "name", textInput(f.meta.name, (v) => v && change({ name: v })));
}

function modelFields(host: HTMLElement, e: { id: string; file: string; pos: [number, number, number]; rotY?: number; scale?: number; upAxis?: "y" | "z"; collide?: boolean }, change: (p: object) => void) {
  row(host, "file", textInput(e.file, (v) => v && change({ file: v })));
  row(host, "pos", vec3Input(e.pos, 0.1, (v) => change({ pos: v })));
  row(host, "turn (deg)", numInput(round3(e.rotY ?? 0), 1, (n) => change({ rotY: n })));
  const currentScale = e.scale ?? 1;
  const unitSel = selectInput([...UNITS.map((u) => u.label), "custom"], unitsValue(currentScale), (v) => {
    const s = unitsScale(v);
    if (s !== null) change({ scale: s });
  });
  row(host, "units", unitSel);
  if (unitsValue(currentScale) === "custom") {
    row(host, "scale (m/unit)", numInput(currentScale, 0.001, (n) => change({ scale: n })));
  }
  row(host, "up axis", selectInput(["y", "z"], e.upAxis ?? "y", (v) => change({ upAxis: v as "y" | "z" })));
  row(host, "solid", checkbox(e.collide !== false, (v) => change({ collide: v })));
  const src = modelReady(e.file);
  const error = modelError(e.file);
  if (error) {
    host.append(emptyNote(`Failed to load: ${error}`));
  } else if (src) {
    const r = modelReport(src, e);
    host.append(emptyNote(`${r.triangles} triangles, size ${round3(r.size[0])} x ${round3(r.size[1])} x ${round3(r.size[2])} m`));
  } else {
    host.append(emptyNote("Loading..."));
  }
  host.append(emptyNote("To load next time, copy the file into public/models/."));
}

function voxelFields(host: HTMLElement, f: Facility) {
  const v = f.voxels;
  if (!v) { host.append(emptyNote("No voxel layer.")); return; }
  host.append(emptyNote(`${v.fills.length} fills, edge ${round3(v.size)} m`));
}
