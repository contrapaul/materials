import type { ChecklistItem, Station } from "../../core/types";
import type { Editor } from "../types";
import { requiresEditor, row, selectInput, textInput } from "../panels/index";

// Inspector fields for checklist items and stations (P10, steps role).
// Stub from the lead: plain fields that already work; the steps role
// replaces them. Every change goes through editor.doc (one undo step).

export function itemFields(host: HTMLElement, e: ChecklistItem, editor: Editor) {
  const ref = { kind: "item" as const, id: e.id };
  const f = editor.facility;
  row(host, "title", textInput(e.title, (v) => editor.doc.change(ref, { title: v })));
  row(host, "stations", requiresEditor(e.stations, (ids) => editor.doc.change(ref, { stations: ids }), (f.stations ?? []).map((s) => s.id)));
  row(host, "requires", requiresEditor(e.requires ?? [], (ids) => editor.doc.change(ref, { requires: ids.length ? ids : undefined }), (f.checklist ?? []).map((i) => i.id).filter((id) => id !== e.id)));
}

export function stationFields(host: HTMLElement, e: Station, editor: Editor) {
  const ref = { kind: "station" as const, id: e.id };
  row(host, "bench", selectInput(editor.facility.benches.map((b) => b.id), e.bench, (v) => editor.doc.change(ref, { bench: v })));
  row(host, "task", textInput(e.task, (v) => editor.doc.change(ref, { task: v })));
}
