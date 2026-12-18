import type * as THREE from "three";
import type { QualityPreset } from "./quality";

// G7 effects: soft contact shading and bloom, on presets with effects only.
// This file never imports the passes: post-passes.ts is loaded on demand,
// so on low and medium (or with the switch off) that code is never fetched.

export interface Post {
  render(): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

/** Whether to load the effects: the preset allows them, `?effects=off` is
 *  not in the URL, and the player has not switched them off. */
export function wantEffects(preset: QualityPreset, search: string, switchedOn: boolean): boolean {
  return preset.effects && new URLSearchParams(search).get("effects") !== "off" && switchedOn;
}

/** Loads the passes and builds them for this renderer, scene and camera. */
export async function loadPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): Promise<Post> {
  const { createPost } = await import("./post-passes");
  return createPost(renderer, scene, camera);
}
