import * as THREE from "three";
import renderJson from "../../data/render.json";
import type { Finish } from "../sim/materials";

// Cubes drawn in one go, each with its own finish (how matt, how metallic,
// how see-through) as well as its own colour: the specimens, and the pieces
// that break off them.

const look = renderJson.voxels;

export interface Voxels {
  mesh: THREE.InstancedMesh;
  setFinish(i: number, finish: Finish): void;
  /** On: one plain matt finish, nothing see-through, so colours that mean
   *  something (stress, temperature) read true. */
  setPlain(on: boolean): void;
  /** How much a cube lights itself, times its own colour: 0 for none.
   *  Hot metal (G7). */
  setGlow(i: number, glow: number): void;
  /** Back to solid, before a new set of finishes. */
  clear(): void;
  dispose(): void;
}

/** A material that reads its finish from the geometry's aFinish attribute,
 *  per cube (instanced) or per vertex. plain: see Voxels.setPlain. */
export function finishMaterial(options: THREE.MeshStandardMaterialParameters = {}) {
  const plain = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ roughness: look.plainRoughness, ...options });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uPlain = plain;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec3 aFinish;
attribute float aGlow;
varying vec3 vFinish;
varying float vTint;
varying float vGlow;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
vFinish = aFinish;
vGlow = aGlow;
#ifdef USE_INSTANCING
vTint = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453) - 0.5;
#else
vTint = 0.0;
#endif`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
uniform float uPlain;
varying vec3 vFinish;
varying float vTint;
varying float vGlow;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
diffuseColor.rgb *= 1.0 + vTint * ${look.tintVariation.toFixed(3)} * (1.0 - uPlain);
diffuseColor.a *= mix(vFinish.z, 1.0, uPlain);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
roughnessFactor = mix(vFinish.x, roughnessFactor, uPlain);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
metalnessFactor = mix(vFinish.y, 0.0, uPlain);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vGlow;`);
  };
  return { mat, plain };
}

export function createVoxels(count: number): Voxels {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const finishes = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
  geo.setAttribute("aFinish", finishes);
  // Geometry without aGlow (the still rigs) reads 0: no glow.
  const glows = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  geo.setAttribute("aGlow", glows);
  const { mat, plain } = finishMaterial();
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;

  // A see-through block is drawn as one skin, not as every cube behind every
  // other: its depth goes down first, then only the nearest faces pass.
  let skin: THREE.InstancedMesh | null = null;
  const addSkin = () => {
    skin = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }), 0);
    skin.instanceMatrix = mesh.instanceMatrix;
    skin.frustumCulled = false;
    skin.renderOrder = 1;
    mesh.renderOrder = 2;
    skin.onBeforeRender = () => { skin!.count = mesh.count; };
    mesh.add(skin);
    mesh.castShadow = false; // a full shadow under glass looks wrong
    mat.transparent = true;
    mat.needsUpdate = true;
  };

  const dropSkin = () => {
    if (!skin) return;
    mesh.remove(skin);
    (skin.material as THREE.Material).dispose();
    skin = null;
    mesh.renderOrder = 0;
    mesh.castShadow = true;
    mat.transparent = false;
    mat.needsUpdate = true;
  };

  return {
    mesh,
    setFinish(i, f) {
      finishes.setXYZ(i, f[0], f[1], f[2]);
      finishes.needsUpdate = true;
      if (f[2] < 1 && !skin) addSkin();
    },
    setPlain(on) { plain.value = on ? 1 : 0; },
    setGlow(i, g) {
      if (glows.getX(i) === g) return;
      glows.setX(i, g);
      glows.needsUpdate = true;
    },
    clear: dropSkin,
    dispose() {
      dropSkin();
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}
