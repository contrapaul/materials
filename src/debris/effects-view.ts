import * as THREE from "three";
import { Puffs, Sparks } from "./effects";
import { DEBRIS } from "./tuning";

// Draws the sparks and dust puffs of effects.ts (G7). Sparks: thin streaks
// along their motion, brighter than white so bloom picks them up where the
// preset has it. Puffs: soft round points that grow and fade. One draw call
// each, and both pools are capped.

const SP = DEBRIS.sparks;
const PF = DEBRIS.puffs;

export interface EffectsView {
  group: THREE.Group;
  /** Sparks from a breaking metal piece, at a world point. */
  sparks(x: number, y: number, z: number): void;
  /** A dust puff at a world point, from the material's colour (0..1 sRGB). */
  puff(x: number, y: number, z: number, rgb: [number, number, number]): void;
  update(dt: number, floorY: number): void;
  clear(): void;
  dispose(): void;
}

const PUFF_VERTEX = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColour;
uniform float uScale;
varying float vAlpha;
varying vec3 vColour;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.01, -mv.z);
  vAlpha = aAlpha;
  vColour = aColour;
}`;

const PUFF_FRAGMENT = `
uniform float uOpacity;
varying float vAlpha;
varying vec3 vColour;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.15, 1.0, r)) * vAlpha * uOpacity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColour, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createEffectsView(seed: number): EffectsView {
  const group = new THREE.Group();
  const sparks = new Sparks(SP.max, SP.speed, SP.gravity, SP.life, seed);
  const puffs = new Puffs(PF.max, PF.radius, PF.life, PF.rise, seed + 1);

  // Sparks: a unit box stretched along each spark's motion.
  const sparkGeo = new THREE.BoxGeometry(1, 1, 1);
  const hot = new THREE.Color(SP.colour).multiplyScalar(SP.glow);
  const sparkMat = new THREE.MeshBasicMaterial({ color: hot });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SP.max);
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  sparkMesh.count = 0;
  group.add(sparkMesh);

  // Puffs: points with their own size, opacity and colour.
  const puffGeo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(PF.max * 3), 3);
  const size = new THREE.BufferAttribute(new Float32Array(PF.max), 1);
  const alpha = new THREE.BufferAttribute(new Float32Array(PF.max), 1);
  const colour = new THREE.BufferAttribute(new Float32Array(PF.max * 3), 3);
  for (const a of [pos, size, alpha, colour]) a.setUsage(THREE.DynamicDrawUsage);
  puffGeo.setAttribute("position", pos);
  puffGeo.setAttribute("aSize", size);
  puffGeo.setAttribute("aAlpha", alpha);
  puffGeo.setAttribute("aColour", colour);
  puffGeo.setDrawRange(0, 0);
  const puffMat = new THREE.ShaderMaterial({
    vertexShader: PUFF_VERTEX,
    fragmentShader: PUFF_FRAGMENT,
    uniforms: { uScale: { value: 400 }, uOpacity: { value: PF.opacity } },
    transparent: true,
    depthWrite: false,
  });
  const puffPoints = new THREE.Points(puffGeo, puffMat);
  puffPoints.frustumCulled = false;
  puffPoints.renderOrder = 3;
  // Point size in pixels for a diameter in metres: half the drawing height
  // over the half-angle's tangent (the projection's y scale).
  const _buf = new THREE.Vector2();
  puffPoints.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(_buf);
    puffMat.uniforms.uScale!.value = _buf.y * 0.5 * camera.projectionMatrix.elements[5]!;
  };
  group.add(puffPoints);

  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const _c = new THREE.Color();

  return {
    group,
    sparks(x, y, z) { sparks.spawn(x, y, z, SP.perPiece); },
    puff(x, y, z, rgb) {
      // Dust is paler than the solid it came from.
      const l = PF.lighten;
      puffs.spawn(x, y, z, [rgb[0] + (1 - rgb[0]) * l, rgb[1] + (1 - rgb[1]) * l, rgb[2] + (1 - rgb[2]) * l]);
    },
    update(dt, floorY) {
      sparks.step(dt, floorY);
      puffs.step(dt);

      let n = 0;
      for (const s of sparks.sparks) {
        _v.set(s.vx, s.vy, s.vz);
        const speed = _v.length();
        if (speed > 1e-6) _q.setFromUnitVectors(UP, _v.divideScalar(speed));
        else _q.identity();
        const left = Math.max(0, s.life / s.span);
        const w = SP.size * (0.4 + 0.6 * left);
        _m.compose(_p.set(s.x, s.y, s.z), _q, _s.set(w, w + speed * 0.02, w));
        sparkMesh.setMatrixAt(n++, _m);
      }
      sparkMesh.count = n;
      sparkMesh.instanceMatrix.needsUpdate = true;

      let k = 0;
      for (const p of puffs.puffs) {
        pos.setXYZ(k, p.x, p.y, p.z);
        size.setX(k, p.radius * 2);
        alpha.setX(k, Puffs.alpha(p));
        _c.setRGB(p.rgb[0], p.rgb[1], p.rgb[2], THREE.SRGBColorSpace);
        colour.setXYZ(k, _c.r, _c.g, _c.b);
        k++;
      }
      puffGeo.setDrawRange(0, k);
      for (const a of [pos, size, alpha, colour]) a.needsUpdate = true;
    },
    clear() {
      sparks.clear();
      puffs.clear();
      sparkMesh.count = 0;
      puffGeo.setDrawRange(0, 0);
    },
    dispose() {
      sparkGeo.dispose();
      sparkMat.dispose();
      sparkMesh.dispose();
      puffGeo.dispose();
      puffMat.dispose();
    },
  };
}
