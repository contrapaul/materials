import { MODEL_FORMATS, registerModel } from "../../model/index";
import type { Editor } from "../types";

/** File > Import model, and the outliner's "+ Add model": pick a model
 *  file, load it, and place it at the origin, selected. */
export function importModel(editor: Editor) {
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
    // 1 = metres; the inspector's scale field changes it.
    const m = { id: editor.doc.nextId("model"), file: path, pos: [0, 0, 0] as [number, number, number], scale: 1, upAxis: "y" as const, collide: true };
    editor.select([editor.doc.add("model", m)]);
  });
  input.click();
}
