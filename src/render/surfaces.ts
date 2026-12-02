import * as THREE from "three";

// P1 skeleton stub, owned by the look role: a plain material. The look role
// ports DART's procedural surfaces (src/render/surfaces.ts in dart) and
// lab-specific ones (sealed concrete, lab tiles, brushed steel, bench laminate).

/** A material for a named surface tinted by colour. Unknown or omitted
 *  surface: plain colour. Callers may share the result; do not mutate it. */
export function surfaceMaterial(surface: string | undefined, colour: string | number): THREE.MeshStandardMaterial {
  void surface;
  return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9 });
}
