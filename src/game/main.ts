import { gpuParity } from "../sim/parity";
import { hints, isTouchDevice } from "../ui/hints";
import * as THREE from "three";
import { createRenderer } from "../render/scene";
import { QUALITY } from "../render/quality";
import { loadPost, wantEffects, type Post } from "../render/post";
import { createPhysics } from "../physics/world";
import { Input } from "../core/input";
import { startLoop } from "../core/loop";
import { PlayerController } from "../player/controller";
import { buildFacility } from "../level/build";
import { preloadModels } from "../model/index";
import { Benches } from "../bench/index";
import type { Facility } from "../core/types";
import { createUi } from "../ui/index";
import { loadRoom } from "../core/room-store";
import { Notebook } from "../training/notebook";
import { Training, type TrainingEvent } from "../training/engine";
import { createHud } from "../hud/index";
import { createNotebookView } from "../notebook/index";

// P1 skeleton: one room, first-person walking, benches you can use.
// Owned by the lead; roles add to their own modules, not to this file.
// Ask in docs/requests/<role>.md if a hook is missing here.

const controlHints = hints(isTouchDevice());
const params = new URLSearchParams(location.search);
const room: Facility = await loadRoom(params.get("room"));
const canvas = document.getElementById("view") as HTMLCanvasElement;
const prompt = document.getElementById("prompt")!;
const status = document.getElementById("status")!;

// Play-in-editor: a way back to the editor on the same room.
if (params.get("from") === "editor") {
  const back = document.createElement("a");
  back.id = "back-to-editor";
  back.textContent = "Back to editor";
  back.href = `editor.html?room=${encodeURIComponent((params.get("room") ?? "").replace(/^local:/, ""))}`;
  document.getElementById("hud")!.append(back);
}

const { renderer, scene, camera } = createRenderer(canvas, { fog: [30, 80], sun: room.lighting?.sun });
const { rapier, world } = await createPhysics();
for (const e of await preloadModels(room)) console.warn(`[model] ${e}`);
const facility = buildFacility(room, scene, rapier, world);
const input = new Input(canvas);
const start = new THREE.Vector3(...room.playerStart.pos);
const player = new PlayerController(rapier, world, start);
player.yaw = room.playerStart.yaw;
const benches = new Benches(room.benches, scene, { world, rapier, prims: room.prims ?? [] });
const eye = new THREE.Vector3();
const feet = new THREE.Vector3();

// G7: contact shading and bloom, loaded only where the preset has them and
// the player has not switched them off; otherwise the plain render.
let post: Post | null = null;
let effectsOn = false, effectsLoading = false;
function setEffects(on: boolean) {
  effectsOn = wantEffects(QUALITY.preset, location.search, on);
  if (!effectsOn || post || effectsLoading) return;
  effectsLoading = true;
  loadPost(renderer, scene, camera)
    .then((p) => { post = p; })
    .catch((e) => console.warn("[effects] not loaded", e))
    .finally(() => { effectsLoading = false; });
}
window.addEventListener("resize", () => post?.setSize(window.innerWidth, window.innerHeight));

const ui = createUi(input, canvas, QUALITY.preset.effects ? setEffects : undefined);
input.lockAllowed = () => !benches.active && !notebookView.open;

// P7: the notebook and the intern checklist. ?unlock=1 opens everything.
const store = (() => { try { return localStorage; } catch { return null; } })();
const notebook = new Notebook(store);
const training = new Training(room, notebook, store, params.get("unlock") === "1");
// Play-in-editor from one checklist item: earlier items count as done.
const at = params.get("at");
if (at) training.startAt(at);
const hud = createHud(training, (ev) => handle(ev));
const notebookView = createNotebookView(training, (ev) => handle(ev));
function handle(ev: TrainingEvent[]) {
  for (const e of ev) if (e.type === "doorOpen") facility.openDoor(e.id);
  hud.events(ev);
}
benches.onFinish = (run) => handle(training.runFinished(notebook.add(run)));

// Shadows are only drawn again when something in them can have moved: a
// bench in use, a door, the voxel layer. Then one frame more, to settle.
renderer.shadowMap.autoUpdate = false;
let moved = true, moving = true;

/** Back from a bench to walking. The mouse is taken again at once, except
 *  after Escape: browsers refuse that, so the player clicks first. */
function leaveBench(byEscape: boolean) {
  benches.exit();
  hud.bench(null);
  if (byEscape) ui.waitForClick();
  else input.requestLock();
}
benches.onBack = leaveBench;

const loop = startLoop({
  frame(dt) {
    input.poll();
    moving = facility.update(dt);
    ui.update(benches.active !== null || notebookView.open); // no pause overlay over the notebook
    if (benches.active || ui.paused || notebookView.open) return;
    const look = input.takeLook(dt);
    player.yaw -= look.yaw;
    player.pitch = THREE.MathUtils.clamp(player.pitch + look.pitch, -1.5, 1.5);
  },
  update(dt) {
    if (ui.paused) { input.endStep(); return; }
    const near = benches.active ? null : benches.nearest(player.eye(1, feet));
    const locked = near ? training.benchLocked(near.id) : [];
    if (input.wasPressed("notebook")) { notebookView.toggle(); if (notebookView.open) document.exitPointerLock(); }
    if (input.wasPressed("use") && !notebookView.open) {
      if (benches.active) leaveBench(false);
      else if (near && !locked.length) {
        benches.enter(near, camera);
        document.exitPointerLock();
        hud.bench(near.id);
        handle(training.enterBench(near.id));
      }
    }
    if (!benches.active && !notebookView.open) player.update(dt, input);
    world.step();
    input.endStep();
    prompt.hidden = !near;
    if (near) prompt.textContent = controlHints.bench(near.kind, locked.length > 0);
  },
  render(_dt, alpha) {
    benches.update();
    if (benches.active) benches.placeCamera(camera, canvas);
    else {
      camera.position.copy(player.eye(alpha, eye));
      camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
    }
    moving ||= benches.moving;
    renderer.shadowMap.needsUpdate = moving || moved;
    moved = moving;
    if (post && effectsOn) post.render();
    else renderer.render(scene, camera);
  },
});
input.setReady();
status.textContent = controlHints.status;
handle(training.start());

// Test hook, as in the spike page.
(window as unknown as { lab: unknown }).lab = { player, benches, loop, room, input, training, notebook, hud, notebookView, facility, parity: gpuParity, effects: () => ({ on: effectsOn, loaded: post !== null }) };
