import type { ClientJob, VoiceLine } from "../../core/types";
import type { Editor } from "../types";
import { requiresEditor, row, textInput } from "../panels/index";

// Inspector fields for client jobs, voice lines and the induction (P10,
// jobs role). Stub from the lead: plain fields that already work.

export function jobFields(host: HTMLElement, e: ClientJob, editor: Editor) {
  const ref = { kind: "job" as const, id: e.id };
  row(host, "title", textInput(e.title, (v) => editor.doc.change(ref, { title: v })));
  row(host, "brief", textInput(e.brief, (v) => editor.doc.change(ref, { brief: v })));
}

export function lineFields(host: HTMLElement, e: VoiceLine, editor: Editor) {
  const ref = { kind: "line" as const, id: e.id };
  row(host, "speaker", textInput(e.speaker ?? "", (v) => editor.doc.change(ref, { speaker: v || undefined })));
  row(host, "text", textInput(e.text, (v) => editor.doc.change(ref, { text: v })));
}

/** The lines played, in order, when the room first loads. */
export function inductionFields(host: HTMLElement, editor: Editor) {
  const f = editor.facility;
  row(host, "induction", requiresEditor(f.induction ?? [], (ids) => editor.doc.change({ kind: "training", id: "training" }, { induction: ids }), (f.lines ?? []).map((l) => l.id)));
}
