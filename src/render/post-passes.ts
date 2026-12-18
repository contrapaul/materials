import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import renderJson from "../../data/render.json";
import type { Post } from "./post";

// The passes behind post.ts, in a file of their own so the bundler puts
// them in their own chunk: only loadPost() imports this.
//
// Scene, then soft contact shading where things meet, then a bloom on what
// is brighter than white (sparks, hot metal, light panels), then tone
// mapping and colour space (OutputPass, from the renderer's own settings).

const FX = renderJson.effects;

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): Post {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const ao = new GTAOPass(scene, camera, size.x, size.y);
  ao.updateGtaoMaterial({
    radius: FX.ao.radius,
    distanceExponent: FX.ao.distanceExponent,
    thickness: FX.ao.thickness,
    distanceFallOff: FX.ao.distanceFallOff,
    scale: FX.ao.scale,
    samples: FX.ao.samples,
  });
  ao.blendIntensity = FX.ao.blend;
  // Worked out at a share of the screen: soft shading needs no more.
  const aoSetSize = ao.setSize.bind(ao);
  ao.setSize = (w: number, h: number) => aoSetSize(Math.max(1, Math.round(w * FX.resolution)), Math.max(1, Math.round(h * FX.resolution)));
  composer.addPass(ao);

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * FX.resolution, size.y * FX.resolution), FX.bloom.strength, FX.bloom.radius, FX.bloom.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const setSize = (w: number, h: number) => {
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  };
  setSize(size.x, size.y);

  return {
    render: () => composer.render(),
    setSize,
    dispose() {
      ao.dispose();
      bloom.dispose();
      composer.dispose();
    },
  };
}
