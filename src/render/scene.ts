import * as THREE from "three";
import { QUALITY, type QualityPreset } from "./quality";
import { addEnvironment } from "./environment";
import renderJson from "../../data/render.json";

const LOOK = renderJson.look;

export interface SceneOptions {
  /** Fog near and far, metres. */
  fog?: [number, number];
  /** Half extent of the key light's shadow camera, metres. */
  shadowRadius?: number;
  /** Shadow map size in pixels, a power of two. */
  shadowMap?: number;
  /** Strength of the key light; 0 leaves it and its shadows out. */
  sun?: number;
}

function toneMappingFor(name: string): THREE.ToneMapping {
  switch (name) {
    case "aces": return THREE.ACESFilmicToneMapping;
    case "agx": return THREE.AgXToneMapping;
    case "neutral": return THREE.NeutralToneMapping;
    default: return THREE.NoToneMapping;
  }
}

/** Tone mapping and shadows, the same in the game and the editor. */
export function setLook(renderer: THREE.WebGLRenderer, preset: QualityPreset) {
  renderer.shadowMap.enabled = preset.shadows;
  renderer.toneMapping = toneMappingFor(LOOK.toneMapping);
  renderer.toneMappingExposure = LOOK.exposure;
}

/** The light every room gets, whatever its own lights: a low fill from sky
 *  and floor, something for shiny things to reflect, and a key light with
 *  shadows where the room has a sun. */
export function addBaseLights(scene: THREE.Scene, opts: SceneOptions, preset: QualityPreset) {
  addEnvironment(scene);
  const f = LOOK.fill;
  scene.add(new THREE.HemisphereLight(f.sky, f.floor, f.intensity));
  const sun = opts.sun ?? 2.2;
  if (sun <= 0) return;
  const key = new THREE.DirectionalLight(0xffffff, sun);
  key.position.set(6, 12, 4);
  key.castShadow = preset.shadows;
  const shadow = Math.min(opts.shadowMap ?? 1024, preset.shadowMapMax);
  key.shadow.mapSize.set(shadow, shadow);
  const r = opts.shadowRadius ?? 12;
  key.shadow.camera.left = key.shadow.camera.bottom = -r;
  key.shadow.camera.right = key.shadow.camera.top = r;
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);
}

/** Lab look: neutral light background, the base lights and the look from
 *  data/render.json. */
export function createRenderer(
  canvas: HTMLCanvasElement,
  opts: SceneOptions = {},
  preset: QualityPreset = QUALITY.preset,
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: preset.antialias });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.pixelRatioMax));
  setLook(renderer, preset);

  const BACKGROUND = 0xe8ebef;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  const fog = opts.fog ?? [30, 90];
  scene.fog = new THREE.Fog(BACKGROUND, fog[0], fog[1]);

  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 200);

  addBaseLights(scene, opts, preset);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  return { renderer, scene, camera };
}
