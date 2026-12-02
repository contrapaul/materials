import { createPhysics } from "../physics/world";
import { BUILTIN_ROOMS, getRoom } from "../core/room-store";
import type { Facility } from "../core/types";
import { FacilityDoc, newFacility } from "./doc";
import type { Editor, EditorEvent, EntryRef, Tool } from "./types";
import { createView } from "./view/index";
import { createPanels } from "./panels/index";
import { createFiles } from "./files/index";
import { placeTools } from "./tools/index";
import { voxelTools } from "./voxel/index";

// P2 skeleton: the editor page. Owned by the lead; roles add to their own
// folders and ask in docs/requests/<role>.md if a hook is missing here.
//
// `?room=<id>`: a stored room. `?room=<builtin id>`: a copy of a committed
// room saved under a new id. Nothing given: a copy of the training room.

const params = new URLSearchParams(location.search);
const { facility, roomId } = await openRoom(params.get("room"));

const listeners: Record<EditorEvent, (() => void)[]> = { change: [], select: [], tool: [] };
const emit = (e: EditorEvent) => listeners[e].forEach((fn) => fn());
const doc = new FacilityDoc(facility);
let selection: EntryRef[] = [];
let tool: Tool | null = null;
const tools = [...placeTools(), ...voxelTools()];

const editor: Editor = {
  doc,
  roomId,
  get selection() { return selection; },
  select(refs) { selection = refs; emit("select"); },
  tools,
  get tool() { return tool; },
  setTool(id) { tool = tools.find((t) => t.id === id) ?? null; emit("tool"); },
  on(event, fn) { listeners[event].push(fn); },
  get facility() { return doc.facility; },
};
doc.onChange(() => {
  // Drop selected refs whose entry is gone (after delete or undo).
  const kept = selection.filter((r) => doc.get(r));
  if (kept.length !== selection.length) { selection = kept; emit("select"); }
  emit("change");
});

const { rapier, world } = await createPhysics();
const roots = {
  bar: document.getElementById("bar")!,
  left: document.getElementById("left")!,
  right: document.getElementById("right")!,
};
createView(editor, document.getElementById("viewport")!, rapier, world);
createPanels(editor, roots);
createFiles(editor, roots.bar);
history.replaceState(null, "", `?room=${encodeURIComponent(roomId)}`);

// Test hook, as on the game page.
(window as unknown as { editor: Editor }).editor = editor;

async function openRoom(param: string | null): Promise<{ facility: Facility; roomId: string }> {
  if (param && !BUILTIN_ROOMS[param]) {
    const stored = await getRoom(param).catch(() => undefined);
    if (stored) return { facility: stored.facility, roomId: stored.id };
  }
  const base = BUILTIN_ROOMS[param ?? "training"] ?? newFacility("room");
  const id = `room-${Date.now().toString(36)}`;
  const copy = JSON.parse(JSON.stringify(base)) as Facility;
  copy.meta.id = id;
  return { facility: copy, roomId: id };
}
