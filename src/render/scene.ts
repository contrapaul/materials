import * as THREE from "three";
import { QUALITY, type QualityPreset } from "./quality";
import renderJson from "../../data/render.json";

interface LookData {
  look: { toneMapping: string; exposure: number };
}

const LOOK = (renderJson as unknown as LookData).look;

/** Lab look: neutral light background, no purple fog, soft key light with
 *  shadows plus a soft fill. Tone mapping and exposure come from
 *  data/render.json's look section. */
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

export function createRenderer(
  canvas: HTMLCanvasElement,
  opts: SceneOptions = {},
  preset: QualityPreset = QUALITY.preset,
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: preset.antialias });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.pixelRatioMax));
  renderer.shadowMap.enabled = preset.shadows;
  renderer.toneMapping = toneMappingFor(LOOK.toneMapping);
  renderer.toneMappingExposure = LOOK.exposure;

  const BACKGROUND = 0xe8ebef;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  const fog = opts.fog ?? [30, 90];
  scene.fog = new THREE.Fog(BACKGROUND, fog[0], fog[1]);

  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 200);

  // Soft fill from sky and floor, then one key with shadows.
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c2cc, 0.9));
  const sun = opts.sun ?? 2.2;
  if (sun > 0) {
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
