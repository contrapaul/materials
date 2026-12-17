import * as THREE from "three";
import renderJson from "../../data/render.json";

// What shiny things reflect: a small picture of a plain room with bright
// ceiling panels, drawn in code from data/render.json's environment section.
// Greys only: a coloured patch tints every metal.

export interface EnvironmentSpec {
  ceiling: number;
  wall: number;
  floor: number;
  panel: number;
  /** Panels: centre around (0 to 1), centre down (0 up, 1 down), width, height. */
  panels: [number, number, number, number][];
}

/** The brightness of the room in each direction, row 0 at the bottom
 *  (three.js's way up for a data texture). Pure, so it is tested headless. */
export function drawEnvironment(w: number, h: number, e: EnvironmentSpec): Float32Array {
  const out = new Float32Array(w * h * 4);
  const smooth = (a: number, b: number, t: number) => {
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, down = 1 - (y + 0.5) / h;
    let v = e.ceiling + (e.wall - e.ceiling) * smooth(0.25, 0.45, down);
    v += (e.floor - v) * smooth(0.5, 0.65, down);
    for (const [pu, pv, pw, ph] of e.panels) {
      const du = Math.abs(u - pu), around = Math.min(du, 1 - du);
      if (around < pw / 2 && Math.abs(down - pv) < ph / 2) v = e.panel;
    }
    const i = (y * w + x) * 4;
    out[i] = out[i + 1] = out[i + 2] = v;
    out[i + 3] = 1;
  }
  return out;
}

export function addEnvironment(scene: THREE.Scene) {
  const e = renderJson.environment;
  const w = 256, h = 128;
  const data = drawEnvironment(w, h, e as unknown as EnvironmentSpec);
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  scene.environment = tex;
  scene.environmentIntensity = e.intensity;
}
