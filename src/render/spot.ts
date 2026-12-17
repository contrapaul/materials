import * as THREE from "three";
import renderJson from "../../data/render.json";
import { QUALITY } from "./quality";

/** A spot light with the lab's shadow settings (data/render.json). The
 *  ceiling lights and the bench lamp are both made here. */
export function spotLight(
  o: { colour: string; intensity: number; range: number; angle: number; penumbra: number },
  castShadow: boolean,
): THREE.SpotLight {
  const spot = new THREE.SpotLight(o.colour, o.intensity, o.range, o.angle, o.penumbra, 1.6);
  const s = renderJson.shadow;
  spot.castShadow = castShadow;
  spot.shadow.mapSize.setScalar(QUALITY.preset.shadowMapMax);
  spot.shadow.radius = s.radius;
  spot.shadow.bias = s.bias;
  spot.shadow.normalBias = s.normalBias;
  return spot;
}
