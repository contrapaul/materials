import { putRoom } from "../../core/room-store";
import type { Editor } from "../types";

// P2 skeleton stub, owned by the files role: saves to IndexedDB on every
// change and adds a Play button. The rooms screen, export, import and help
// are the files role's task.

export function createFiles(editor: Editor, bar: HTMLElement) {
  const save = () => putRoom({ id: editor.roomId, facility: editor.facility, updated: Date.now() });
  editor.on("change", () => void save());
  const play = document.createElement("button");
  play.textContent = "Play";
  play.addEventListener("click", async () => {
    await save();
    location.href = `index.html?room=local:${encodeURIComponent(editor.roomId)}&from=editor`;
  });
  bar.append(play);
  void save();
}
