// The editor's 3D view: room rebuilt on every change, markers for the
// things the builder does not draw, selection outline, transform handles
// on a single selectable entry, camera from camera.ts.
import { hasCeiling } from "../../level/validate";
import * as THREE from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { Rapier } from "../../physics/world";
import { buildFacility } from "../../level/build";
import { addBaseLights, setLook } from "../../render/scene";
import { QUALITY } from "../../render/quality";
import { modelReady, modelMatrix, preloadModels } from "../../model/index";
import { MesherPool } from "../../voxel/mesher-pool";
import type { BuiltFacility } from "../../core/types";
import type { Editor, EntryRef, PickHit } from "../types";
import { EditorCamera, CAM } from "./camera";
import { markerFor, type Marker } from "./markers";
import { patchFor } from "./patch";

export interface EditorView { dispose(): void; }

const GRID = 0.1;
const ROTATE_STEP = 15;
const HANDLE_KINDS = new Set(["prim", "light", "door", "bench", "start", "model"]);

export function createView(editor: Editor, host: HTMLElement, rapier: Rapier, world: RAPIER.World): EditorView {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(renderer.domElement);
  setLook(renderer, QUALITY.preset);
  const scene = new THREE.Scene();
  addBaseLights(scene, { sun: editor.facility.lighting?.sun }, QUALITY.preset);

  // Open inside the room: pull back along the direction the start faces,
  // but not past the room's edge, so a small room still opens in frame.
  const start = editor.facility.playerStart;
  const shell = editor.facility.shell;
  // A room made only of models (P9) has no shell yet when the view opens
  // (models load later): use a 20 m square around the start instead.
  const span = (lo: (b: (typeof shell)[number]) => number, hi: (b: (typeof shell)[number]) => number, at: number): [number, number] =>
    shell.length ? [Math.min(...shell.map(lo)) + 0.4, Math.max(...shell.map(hi)) - 0.4] : [at - 10, at + 10];
  const [minX, maxX] = span((b) => b.pos[0] - b.size[0] / 2, (b) => b.pos[0] + b.size[0] / 2, start.pos[0]);
  const [minZ, maxZ] = span((b) => b.pos[2] - b.size[2] / 2, (b) => b.pos[2] + b.size[2] / 2, start.pos[2]);
  const dir = new THREE.Vector3(Math.sin(start.yaw), 0, Math.cos(start.yaw));
  // An open room (no ceiling, often just a floor) is seen from outside it.
  const open = !hasCeiling(shell);
  let backLimit = CAM.openBack;
  if (!open) {
    if (dir.x > 0.01) backLimit = Math.min(backLimit, (maxX - start.pos[0]) / dir.x);
    else if (dir.x < -0.01) backLimit = Math.min(backLimit, (minX - start.pos[0]) / dir.x);
    if (dir.z > 0.01) backLimit = Math.min(backLimit, (maxZ - start.pos[2]) / dir.z);
    else if (dir.z < -0.01) backLimit = Math.min(backLimit, (minZ - start.pos[2]) / dir.z);
  }
  const ceilingY = shell.length && !open ? Math.max(...shell.map((b) => b.pos[1] + b.size[1] / 2)) - 0.6 : Infinity; // below the ceiling
  const back = Math.max(0.5, backLimit);
  const camY = Math.min(start.pos[1] + CAM.openUp, ceilingY);
  const center = new THREE.Vector3((minX + maxX) / 2, 0.6, (minZ + maxZ) / 2);
  const spot = {
    pos: [start.pos[0] + dir.x * back, camY, start.pos[2] + dir.z * back] as [number, number, number],
    target: [center.x, center.y, center.z] as [number, number, number],
  };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
  camera.position.set(...spot.pos);
  camera.lookAt(...spot.target);

  const mesher = new MesherPool();
  let built: BuiltFacility | null = null;
  let markers = new THREE.Group();
  let markerData = new Map<string, Marker>();
  const raycaster = new THREE.Raycaster();

  const proxy = new THREE.Object3D();
  proxy.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ visible: false })));
  scene.add(proxy);

  const controls = new TransformControls(camera, renderer.domElement);
  controls.setTranslationSnap(GRID);
  controls.setRotationSnap(ROTATE_STEP * Math.PI / 180);
  controls.setScaleSnap(GRID);
  controls.setSize(CAM.handleSize);
  scene.add(controls.getHelper());
  controls.enabled = false;

  const outline = new THREE.Group();
  scene.add(outline);

  function rebuild(measure = false) {
    const t0 = performance.now();
    built?.dispose();
    scene.remove(markers);
    markers.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const s = o as THREE.Sprite;
      if (s.material) (s.material as THREE.SpriteMaterial).map?.dispose();
    });
    markers = new THREE.Group();
    markerData = new Map();
    const f = editor.facility;
    built = buildFacility(f, scene, rapier, world, mesher);
    // Models still loading: build again once they arrive.
    const waiting = (f.models ?? []).filter((m) => !modelReady(m.file)).map((m) => m.file);
    if (waiting.length) {
      void preloadModels(f).then((errors) => {
        for (const e of errors) console.warn(`[model] ${e}`);
        if (waiting.some((file) => modelReady(file))) rebuild();
      });
    }
    for (const b of f.benches ?? []) addMarker("bench", b.id, markerFor("bench", b));
    for (const l of f.lights ?? []) addMarker("light", l.id, markerFor("light", l));
    for (const d of f.doors ?? []) if (!d.requires || d.requires.length === 0) addMarker("door", d.id, markerFor("door", d));
    addMarker("start", "start", markerFor("start", f.playerStart));
    scene.add(markers);
    if (measure) console.info(`[view] full rebuild ${Math.round(performance.now() - t0)} ms`);
    refreshSelection();
  }

  function addMarker(kind: string, id: string, m: Marker) {
    m.object.userData.entry = { kind, id } as EntryRef;
    markers.add(m.object);
    markerData.set(`${kind}:${id}`, m);
  }

  function objectFor(ref: EntryRef): THREE.Object3D | null {
    if (built) {
      let found: THREE.Object3D | null = null;
      built.group.traverse((o) => {
        if (o.userData.entry && (o.userData.entry as EntryRef).kind === ref.kind && (o.userData.entry as EntryRef).id === ref.id) found = o;
      });
      if (found) return found;
    }
    return markerData.get(`${ref.kind}:${ref.id}`)?.object ?? null;
  }

  // Modes: W translate, E rotate, R scale (prims and doors only).
  let mode: "translate" | "rotate" | "scale" = "translate";

  function scaleable(ref: EntryRef | undefined) {
    return !!ref && (ref.kind === "prim" || ref.kind === "door");
  }

  function currentMode(): "translate" | "rotate" | "scale" {
    const ref = editor.selection[0];
    if (mode === "scale" && !scaleable(ref)) return "translate";
    return mode;
  }

  function refreshSelection() {
    outline.clear();
    controls.detach();
    controls.enabled = false;
    while (proxy.children.length > 1) proxy.remove(proxy.children[proxy.children.length - 1]);
    proxy.position.set(0, 0, 0);
    proxy.rotation.set(0, 0, 0);
    proxy.scale.set(1, 1, 1);

    const sel = editor.selection;
    for (const ref of sel) {
      const obj = objectFor(ref);
      if (!obj) continue;
      outline.add(new THREE.Box3Helper(new THREE.Box3().setFromObject(obj), 0xffd23f));
    }
    if (sel.length === 1 && HANDLE_KINDS.has(sel[0].kind)) attachHandles(sel[0]);
  }

  function attachHandles(ref: EntryRef) {
    const entry = editor.doc.get(ref) as never;
    if (!entry) return;
    const f = editor.facility;
    if (ref.kind === "start") {
      const s = f.playerStart;
      proxy.position.set(s.pos[0], s.pos[1], s.pos[2]);
      proxy.rotation.set(0, s.yaw, 0);
      proxy.scale.set(1, 1, 1);
    } else if (ref.kind === "bench") {
      const b = entry as { pos: [number, number, number]; facing: number };
      proxy.position.set(b.pos[0], b.pos[1], b.pos[2]);
      proxy.rotation.set(0, b.facing, 0);
      proxy.scale.set(1, 1, 1);
    } else if (ref.kind === "door") {
      const d = entry as { pos: [number, number, number]; size: [number, number, number] };
      proxy.position.set(d.pos[0], d.pos[1], d.pos[2]);
      proxy.rotation.set(0, 0, 0);
      proxy.scale.set(d.size[0], d.size[1], d.size[2]);
    } else if (ref.kind === "model") {
      const m = entry as { pos: [number, number, number]; rotY?: number };
      proxy.position.set(m.pos[0], m.pos[1], m.pos[2]);
      proxy.rotation.set(0, (m.rotY ?? 0) * Math.PI / 180, 0);
      proxy.scale.set(1, 1, 1);
    } else if (ref.kind === "light") {
      const l = entry as { pos: [number, number, number]; rot?: [number, number, number] };
      proxy.position.set(l.pos[0], l.pos[1], l.pos[2]);
      const r = l.rot ?? [0, 0, 0];
      proxy.rotation.set(r[0] * Math.PI / 180, r[1] * Math.PI / 180, r[2] * Math.PI / 180);
      proxy.scale.set(1, 1, 1);
    } else {
      const p = entry as { pos: [number, number, number]; size: [number, number, number]; rot?: [number, number, number] };
      proxy.position.set(p.pos[0], p.pos[1], p.pos[2]);
      const r = p.rot ?? [0, 0, 0];
      proxy.rotation.set(r[0] * Math.PI / 180, r[1] * Math.PI / 180, r[2] * Math.PI / 180);
      proxy.scale.set(p.size[0], p.size[1], p.size[2]);
    }
    controls.setMode(currentMode());
    controls.attach(proxy);
    controls.enabled = true;
  }

  controls.addEventListener("objectChange", () => {
    const ref = editor.selection[0];
    if (!ref) return;
    const obj = objectFor(ref);
    if (!obj) return;
    if (ref.kind === "model") {
      const f = editor.facility;
      const m = (f.models ?? []).find((mm) => mm.id === ref.id);
      if (m) {
        obj.matrixAutoUpdate = false;
        obj.matrix.copy(modelMatrix({ ...m, pos: [proxy.position.x, proxy.position.y, proxy.position.z], rotY: proxy.rotation.y * 180 / Math.PI }));
        obj.updateMatrixWorld(true);
      }
    } else {
      obj.position.copy(proxy.position);
      obj.scale.copy(proxy.scale);
      obj.rotation.copy(proxy.rotation);
      if (ref.kind === "start") obj.position.y = proxy.position.y + 0.08;
    }
  });

  controls.addEventListener("dragging-changed", (e) => {
    if (e.value) return;
    const ref = editor.selection[0];
    if (!ref || !HANDLE_KINDS.has(ref.kind)) return;
    const entry = editor.doc.get(ref) as never;
    if (!entry) return;
    const d = {
      pos: [proxy.position.x, proxy.position.y, proxy.position.z] as [number, number, number],
      rotDeg: [proxy.rotation.x * 180 / Math.PI, proxy.rotation.y * 180 / Math.PI, proxy.rotation.z * 180 / Math.PI] as [number, number, number],
      scale: [proxy.scale.x, proxy.scale.y, proxy.scale.z] as [number, number, number],
    };
    editor.doc.change(ref, patchFor(ref.kind as "prim", entry, d));
  });

  // Ceiling cut-away: a shell box whose bottom is above head height is moved
  // to layer 1 (not drawn, not picked) while the camera is above its bottom,
  // so orbiting out over the room shows the inside instead of the roof.
  const CUT_HEIGHT = 2.5;
  function cutAway() {
    built?.group.traverse((o) => {
      const e = o.userData.entry as EntryRef | undefined;
      if (e?.kind !== "shell" || !(o as THREE.Mesh).isMesh) return;
      const b = editor.doc.get(e) as { pos: number[]; size: number[] } | undefined;
      if (!b) return;
      const bottom = b.pos[1]! - b.size[1]! / 2;
      if (bottom >= CUT_HEIGHT && camera.position.y > bottom) o.layers.set(1);
      else o.layers.set(0);
    });
  }

  const castRaycaster = new THREE.Raycaster();
  function cast(origin: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
    if (!built) return null;
    castRaycaster.set(origin, dir.clone().normalize());
    castRaycaster.far = max;
    return castRaycaster.intersectObjects([built.group], true)[0]?.distance ?? null;
  }

  function pick(x: number, y: number): PickHit | null {
    scene.updateMatrixWorld();
    raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
    // A marker is picked in front of the level behind it, like DART.
    const markerHits = raycaster.intersectObjects([...markers.children], true);
    if (markerHits.length) {
      const hit = markerHits[0]!;
      let node: THREE.Object3D | null = hit.object;
      while (node && node.parent !== markers) node = node.parent;
      const entry = (node?.userData.entry as EntryRef | undefined) ?? null;
      const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      return { point: hit.point, normal, entry, button: 0, shift: false, eye: camera.position.clone(), cast };
    }
    if (!built) return null;
    const hits = raycaster.intersectObjects([built.group], true);
    const hit = hits[0];
    if (!hit) return null;
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.entry) o = o.parent;
    const entry = (o?.userData.entry as EntryRef | undefined) ?? null;
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    return { point: hit.point, normal, entry, button: 0, shift: false, eye: camera.position.clone(), cast };
  }

  const nav = new EditorCamera(camera, renderer.domElement, (x, y) => pick(x, y)?.point ?? null);

  let dragEndedAt = 0;
  controls.addEventListener("dragging-changed", (e) => { if (!e.value) dragEndedAt = performance.now(); });

  renderer.domElement.addEventListener("pointerup", (e) => {
    if (e.button !== 0) return;
    if (nav.swallowClick) { nav.swallowClick = false; return; }
    if (controls.dragging || performance.now() - dragEndedAt < 250) return;
    const r = renderer.domElement.getBoundingClientRect();
    const ndc = [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1] as [number, number];
    const hit = pick(ndc[0], ndc[1]);
    if (editor.tool && hit) {
      hit.button = 0; hit.shift = e.shiftKey;
      editor.tool.onPick(hit, editor);
      return;
    }
    if (hit?.entry) {
      if (e.shiftKey) {
        const cur = editor.selection;
        const has = cur.some((s) => s.kind === hit.entry!.kind && s.id === hit.entry!.id);
        editor.select(has ? cur.filter((s) => !(s.kind === hit.entry!.kind && s.id === hit.entry!.id)) : [...cur, hit.entry!]);
      } else {
        editor.select([hit.entry]);
      }
    } else {
      editor.select([]);
    }
  });

  window.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    if (e.code === "KeyW") { mode = "translate"; refreshSelection(); }
    if (e.code === "KeyE") { mode = "rotate"; refreshSelection(); }
    if (e.code === "KeyR") { mode = "scale"; refreshSelection(); }
  });

  editor.on("change", () => rebuild());
  editor.on("select", () => refreshSelection());

  rebuild(true);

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
    cutAway();
    renderer.render(scene, camera);
  };
  frame();

  return { dispose: () => { cancelAnimationFrame(raf); built?.dispose(); renderer.dispose(); } };
}
