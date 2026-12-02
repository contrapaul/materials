import type { Editor } from "../types";

// P2 skeleton stub, owned by the panels role: an outliner of ids, palette
// buttons, undo and redo, and the selection as JSON. Real inspectors,
// problems panel, keyboard shortcuts and styling are the panels role's task.

export interface PanelRoots {
  /** Top bar (the files role also adds buttons here). */
  bar: HTMLElement;
  /** Left column: palette and outliner. */
  left: HTMLElement;
  /** Right column: inspector and problems. */
  right: HTMLElement;
}

export function createPanels(editor: Editor, roots: PanelRoots) {
  const undo = button("Undo", () => editor.doc.undo());
  const redo = button("Redo", () => editor.doc.redo());
  roots.bar.prepend(undo, redo);
  const palette = document.createElement("div");
  const outliner = document.createElement("div");
  const inspector = document.createElement("pre");
  roots.left.append(palette, outliner);
  roots.right.append(inspector);

  function draw() {
    palette.replaceChildren(
      button("Select", () => editor.setTool(null)),
      ...editor.tools.map((t) => button(t.label, () => editor.setTool(t.id))),
    );
    outliner.replaceChildren(
      ...editor.doc.allIds().map((id) => {
        const kind = (["shell", "prim", "light", "bench", "door"] as const).find((k) => editor.doc.list(k).some((e) => e.id === id))!;
        return button(id, () => editor.select([{ kind, id }]));
      }),
    );
    const sel = editor.selection[0];
    inspector.textContent = sel ? JSON.stringify(editor.doc.get(sel), null, 1) : "";
  }
  editor.on("change", draw);
  editor.on("select", draw);
  editor.on("tool", draw);
  draw();
}

function button(label: string, fn: () => void) {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", fn);
  return b;
}
