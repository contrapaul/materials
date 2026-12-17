import { BUILTIN_ROOMS, deleteRoom, listRooms, putRoom, type StoredRoom } from "../../core/room-store";
import { newFacility } from "../doc";
import type { Editor } from "../types";
import { exportFileName, readRoomFile, roomFileText } from "./file";
import { keptModels } from "../../model/embed";
import { importModel } from "./model";

// The File menu (as in DART's builder), help and play, as one bar group. Every change
// saves to IndexedDB (debounced); Play waits for the save to finish.

const SAVE_DEBOUNCE_MS = 300;

export function createFiles(editor: Editor, bar: HTMLElement) {
  const status = document.createElement("span");
  status.className = "files-status";
  status.textContent = "Saved";

  let saveTimer: number | undefined;
  let saving = Promise.resolve();
  const save = () => {
    status.textContent = "Saving";
    saving = putRoom({ id: editor.roomId, facility: editor.facility, updated: Date.now(), models: keptModels(editor.models, editor.facility) })
      .then(() => { status.textContent = "Saved"; })
      .catch(() => { status.textContent = "Save failed"; });
    return saving;
  };
  const scheduleSave = () => {
    window.clearTimeout(saveTimer);
    status.textContent = "Saving";
    saveTimer = window.setTimeout(() => void save(), SAVE_DEBOUNCE_MS);
  };
  editor.on("change", scheduleSave);
  void save();

  const menu = document.createElement("details");
  menu.className = "files-menu";
  const summary = document.createElement("summary");
  summary.textContent = "File";
  const items = document.createElement("div");
  items.className = "files-menu-items";
  items.append(
    button("New", () => newRoom()),
    button("Open", () => openDialog("Rooms", renderRooms)),
    button("Export", () => exportRoom()),
    button("Import", () => pickImportFile()),
    button("Import model", () => importModel(editor)),
  );
  menu.append(summary, items);
  // Closes once one of its buttons is used, and on a click anywhere else.
  items.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("button")) menu.open = false; });
  document.addEventListener("pointerdown", (e) => { if (menu.open && !menu.contains(e.target as Node)) menu.open = false; });
  const helpBtn = button("Help", () => openDialog("Help", renderHelp));
  editor.play = async (at?: string) => {
    window.clearTimeout(saveTimer);
    await save();
    const from = at ? `&at=${encodeURIComponent(at)}` : "";
    location.href = `index.html?room=local:${encodeURIComponent(editor.roomId)}&from=editor${from}`;
  };
  const play = button("Play", () => void editor.play!());
  bar.prepend(menu);
  bar.append(status, helpBtn, play);

  // ---- dialogs ---------------------------------------------------------

  function openDialog(title: string, render: (body: HTMLElement) => void) {
    const backdrop = document.createElement("div");
    backdrop.className = "files-backdrop";
    const dialog = document.createElement("div");
    dialog.className = "files-dialog";
    const h = document.createElement("h2");
    h.textContent = title;
    const body = document.createElement("div");
    body.className = "files-body";
    const close = button("Close", () => backdrop.remove());
    dialog.append(h, body, close);
    backdrop.append(dialog);
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });
    document.body.append(backdrop);
    render(body);
  }

  // ---- rooms screen ----------------------------------------------------

  async function renderRooms(body: HTMLElement) {
    body.textContent = "Loading...";
    const stored = await listRooms().catch(() => [] as StoredRoom[]);
    stored.sort((a, b) => b.updated - a.updated);
    body.replaceChildren();
    body.append(text("[Paul]"));

    body.append(button("New", () => newRoom()));

    for (const row of stored) {
      const div = document.createElement("div");
      div.className = "files-row";
      const name = document.createElement("div");
      name.textContent = row.facility.meta.name || "[Paul]";
      const date = document.createElement("div");
      date.className = "hint";
      date.textContent = row.updated ? new Date(row.updated).toLocaleString() : "";
      div.append(name, date);
      const btns = document.createElement("div");
      btns.className = "row";
      btns.append(
        button("Open", () => { location.href = `editor.html?room=${encodeURIComponent(row.id)}`; }),
        button("Delete", () => {
          if (!window.confirm(`Delete "${row.facility.meta.name || row.id}"? This cannot be undone.`)) return;
          void deleteRoom(row.id).then(() => {
            if (row.id === editor.roomId) location.href = "editor.html";
            else location.reload();
          });
        }),
      );
      div.append(btns);
      body.append(div);
    }

    const h = document.createElement("h3");
    h.textContent = "Built-in rooms (opened as a copy)";
    body.append(h);
    for (const id of Object.keys(BUILTIN_ROOMS)) {
      const div = document.createElement("div");
      div.className = "files-row";
      const name = document.createElement("div");
      name.textContent = BUILTIN_ROOMS[id]!.meta.name || id;
      const meta = document.createElement("div");
      meta.className = "hint";
      meta.textContent = "Copy of built-in";
      const btns = document.createElement("div");
      btns.className = "row";
      btns.append(button("Open", () => { location.href = `editor.html?room=${encodeURIComponent(id)}`; }));
      div.append(name, meta, btns);
      body.append(div);
    }
  }

  // ---- export / import helpers wired outside the dialog closures --------

  function newRoom() {
    const id = `room-${Date.now().toString(36)}`;
    void putRoom({ id, facility: newFacility(id), updated: Date.now() }).then(() => {
      location.href = `editor.html?room=${encodeURIComponent(id)}`;
    });
  }

  function exportRoom() {
    const facility = editor.facility;
    const blob = new Blob([roomFileText(facility, editor.models)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(facility);
    a.click();
    URL.revokeObjectURL(url);
  }

  function pickImportFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const r = readRoomFile(text);
      if (!r.facility) {
        openDialog("Import failed", (body) => {
          const p = document.createElement("p");
          p.textContent = "This file could not be used as a room:";
          body.append(p);
          const ul = document.createElement("ul");
          for (const e of r.errors) {
            const li = document.createElement("li");
            li.textContent = e;
            ul.append(li);
          }
          body.append(ul);
        });
        return;
      }
      const id = `room-${Date.now().toString(36)}`;
      r.facility.meta.id = id;
      r.facility.meta.name = r.facility.meta.name || file.name.replace(/\.json$/, "");
      await putRoom({ id, facility: r.facility, updated: Date.now(), models: r.models });
      location.href = `editor.html?room=${encodeURIComponent(id)}`;
    });
    input.click();
  }

  function renderHelp(body: HTMLElement) {
    body.append(text("[Paul]"));
    const sections: [string, [string, string][]][] = [
      ["Mouse", [
        ["Left click", "Select. With a tool armed, place one."],
        ["Right drag", "Orbit."],
        ["Middle drag", "Pan."],
        ["Wheel", "Zoom."],
      ]],
      ["Keys", [
        ["Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z", "Undo, redo."],
        ["Ctrl/Cmd+D", "Duplicate the selection."],
        ["Delete", "Delete the selection."],
        ["Escape", "Drop the armed tool, then the selection."],
        ["Tab or Play", "Play the room (the editor saves first)."],
      ]],
      ["Tools", [
        ["Box, Cylinder", "Place a prim on the clicked surface."],
        ["Benches", "Place a tensile or press bench."],
        ["Point, Spot, Rect", "Place a light."],
        ["Door", "Place a door on a wall."],
        ["Start", "Move the player start."],
        ["Paint, Erase, Bucket", "Voxel layer tools."],
      ]],
    ];
    for (const [title, rows] of sections) {
      const h = document.createElement("h3");
      h.textContent = title;
      body.append(h);
      const table = document.createElement("table");
      table.className = "files-help";
      for (const [k, v] of rows) {
        const tr = document.createElement("tr");
        const td1 = document.createElement("td");
        td1.textContent = k;
        const td2 = document.createElement("td");
        td2.textContent = v;
        tr.append(td1, td2);
        table.append(tr);
      }
      body.append(table);
    }
  }
}

function button(label: string, fn: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", fn);
  return b;
}

function text(s: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "hint";
  p.textContent = s;
  return p;
}

// Inline styles for the dialog and bar additions. The panels role owns
// editor.css; these are small and local to the files module.
const style = document.createElement("style");
style.textContent = `
  .files-status { padding: 0 .4rem; opacity: .75; font-size: .85rem; }
  .files-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.5); display: flex; align-items: center; justify-content: center; z-index: 100; }
  .files-dialog { background: var(--ed-panel, #1c1e22); color: var(--ed-text, #e8e8e8); border: 1px solid var(--ed-border, #333); border-radius: 8px; padding: 1rem 1.25rem; max-width: 34rem; width: 92vw; max-height: 80vh; overflow-y: auto; }
  .files-dialog h2 { margin: 0 0 .5rem; font-size: 1.1rem; }
  .files-dialog h3 { margin: 1rem 0 .25rem; font-size: .9rem; opacity: .85; }
  .files-dialog .row { display: flex; gap: .35rem; margin-top: .3rem; }
  .files-row { display: flex; flex-direction: column; gap: .2rem; border: 1px solid var(--ed-border, #333); border-radius: 6px; padding: .5rem .6rem; margin: .4rem 0; }
  .files-body .row { display: flex; gap: .35rem; margin-top: .3rem; }
  .files-help td { padding: .15rem .4rem .15rem 0; text-align: left; vertical-align: top; }
  .hint { opacity: .75; font-size: .85rem; }
  .files-menu { position: relative; }
  .files-menu > summary { list-style: none; cursor: pointer; padding: 2px 10px; border: 1px solid var(--ed-line); border-radius: 4px; }
  .files-menu > summary::-webkit-details-marker { display: none; }
  .files-menu[open] > summary { border-color: var(--ed-accent); }
  .files-menu-items { position: absolute; top: calc(100% + 4px); left: 0; z-index: 50; display: flex; flex-direction: column; gap: 3px; padding: 4px; min-width: 9rem; background: var(--ed-panel); border: 1px solid var(--ed-accent); border-radius: 4px; }
  .files-menu-items button { text-align: left; }
`;
document.head.append(style);
