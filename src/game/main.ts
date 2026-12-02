import * as THREE from "three";
import { createRenderer } from "../render/scene";
import { createPhysics } from "../physics/world";
import { Input } from "../core/input";
import { startLoop } from "../core/loop";
import { PlayerController } from "../player/controller";
import { buildFacility } from "../level/build";
import { Benches } from "../bench/index";
import type { Facility } from "../core/types";
import { createUi } from "../ui/index";
import { loadRoom } from "../core/room-store";

// P1 skeleton: one room, first-person walking, benches you can use.
// Owned by the lead; roles add to their own modules, not to this file.
// Ask in docs/requests/<role>.md if a hook is missing here.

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

const { renderer, scene, camera } = createRenderer(canvas, { fog: [30, 80] });
const { rapier, world } = await createPhysics();
const facility = buildFacility(room, scene, rapier, world);
const input = new Input(canvas);
const start = new THREE.Vector3(...room.playerStart.pos);
const player = new PlayerController(rapier, world, start);
player.yaw = room.playerStart.yaw;
const benches = new Benches(room.benches, scene);
const eye = new THREE.Vector3();
const feet = new THREE.Vector3();

const ui = createUi(input, canvas);

const loop = startLoop({
  frame(dt) {
    input.poll();
    facility.update(dt);
    ui.update(benches.active !== null);
    if (benches.active || ui.paused) return;
    const look = input.takeLook(dt);
    player.yaw -= look.yaw;
    player.pitch = THREE.MathUtils.clamp(player.pitch + look.pitch, -1.5, 1.5);
  },
  update(dt) {
    if (ui.paused) { input.endStep(); return; }
    const near = benches.active ? null : benches.nearest(player.eye(1, feet));
    if (input.wasPressed("use")) {
      if (benches.active) benches.exit();
      else if (near) { benches.enter(near, camera); document.exitPointerLock(); }
    }
    if (!benches.active) player.update(dt, input);
    world.step();
    input.endStep();
    prompt.hidden = !near;
    if (near) prompt.textContent = `E: use ${near.kind} bench`;
  },
  render(_dt, alpha) {
    benches.update();
    if (benches.active) benches.placeCamera(camera);
    else {
      camera.position.copy(player.eye(alpha, eye));
      camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
    }
    renderer.render(scene, camera);
  },
});
input.setReady();
status.textContent = "Click to look around. WASD to walk, E at a bench.";

// Test hook, as in the spike page.
(window as unknown as { lab: unknown }).lab = { player, benches, loop, room, input };
