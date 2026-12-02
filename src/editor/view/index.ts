import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { Rapier } from "../../physics/world";
import { buildFacility } from "../../level/build";
import { MesherPool } from "../../voxel/mesher-pool";
import type { BuiltFacility } from "../../core/types";
import type { Editor, EntryRef, PickHit } from "../types";

// P2 skeleton stub, owned by the view role: draws the room with the game's
// own builder (rebuilt on every change), a fixed camera, click to select or
// to use the armed tool. Orbit camera, markers for start, benches and
// lights, selection highlight and transform handles are the view role's
// task.

export interface EditorView {
  dispose(): void;
}

export function createView(editor: Editor, host: HTMLElement, rapier: Rapier, world: RAPIER.World): EditorView {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.5));
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
  camera.position.set(0, 12, 12);
  camera.lookAt(0, 0, 0);
  const mesher = new MesherPool();
  let built: BuiltFacility | null = null;

  function rebuild() {
    built?.dispose();
    built = buildFacility(editor.facility, scene, rapier, world, mesher);
  }
  editor.on("change", rebuild);
  rebuild();

  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener("pointerdown", (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = built ? ray.intersectObject(built.group, true)[0] : undefined;
    if (!hit) return editor.select([]);
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.entry) o = o.parent;
    const entry = (o?.userData.entry as EntryRef | undefined) ?? null;
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const pick: PickHit = { point: hit.point, normal, entry, button: e.button, shift: e.shiftKey };
    if (editor.tool) editor.tool.onPick(pick, editor);
    else editor.select(entry ? [entry] : []);
  });

  let raf = 0;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const w = host.clientWidth, h = host.clientHeight;
    if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio())) {
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    built?.update(1 / 60);
    renderer.render(scene, camera);
  };
  frame();
  return { dispose: () => { cancelAnimationFrame(raf); built?.dispose(); renderer.dispose(); } };
}
