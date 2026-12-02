// Markers for the things the room builder does not draw: start, benches,
// lights (a bulb), and doors that require nothing (since the game draws
// nothing for them). Ported from DART's markers.ts, kept to what the
// facility format has.
import * as THREE from "three";
import type { BenchDef, FacilityLight, FacilityDoor, Vec3 } from "../../core/types";

export interface Marker {
  object: THREE.Object3D;
  pos: Vec3;
  /** Degrees XYZ; only Y is edited on the things that turn by yaw. */
  rot: Vec3;
  /** The size for the scale handles, or null when the entry has none. */
  size: Vec3 | null;
  kind: "start" | "bench" | "light" | "door";
}

const START_COLOUR = "#38d6a0";
const BENCH_COLOUR = "#d6a238";
const DOOR_COLOUR = "#9a6bd6";

function paint(colour: string, opacity = 1) {
  return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
}

function labelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 64;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "rgba(20, 12, 40, 0.85)";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "#fff6e8";
  g.font = "28px sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

/** A facing arrow: a shaft and a cone pointing -z (yaw 0 faces -z). */
function facingArrow(colour: string, length = 1.2): THREE.Group {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, length), paint(colour));
  shaft.position.z = -length / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 4), paint(colour));
  head.rotation.x = -Math.PI / 2;
  head.position.z = -length - 0.3;
  group.add(shaft, head);
  return group;
}

export function startMarker(s: { pos: Vec3; yaw: number }): Marker {
  const group = new THREE.Group();
  group.add(facingArrow(START_COLOUR, 1.0));
  group.position.set(s.pos[0], s.pos[1] + 0.08, s.pos[2]);
  group.rotation.y = s.yaw;
  return { object: group, pos: s.pos, rot: [0, (s.yaw * 180) / Math.PI, 0], size: null, kind: "start" };
}

export function benchMarker(b: BenchDef): Marker {
  const group = new THREE.Group();
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.4), paint(BENCH_COLOUR));
  block.position.y = 0.12;
  const sprite = labelSprite(b.kind);
  sprite.position.y = 0.55;
  const arrow = facingArrow(BENCH_COLOUR, 0.9);
  arrow.position.y = 0.06;
  group.add(block, sprite, arrow);
  group.position.set(b.pos[0], b.pos[1], b.pos[2]);
  group.rotation.y = b.facing;
  return { object: group, pos: b.pos, rot: [0, (b.facing * 180) / Math.PI, 0], size: null, kind: "bench" };
}

export function lightMarker(l: FacilityLight): Marker {
  const group = new THREE.Group();
  const colour = new THREE.Color(l.colour);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 12),
    new THREE.MeshStandardMaterial({ color: l.colour, emissive: colour, emissiveIntensity: 1.4, roughness: 0.4 }),
  );
  group.add(bulb);
  if (l.kind === "spot") {
    const range = Math.max(1, l.range);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(Math.tan(0.25) * range, range, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: colour, wireframe: true, transparent: true, opacity: 0.4 }),
    );
    cone.position.y = -range / 2;
    group.add(cone);
  }
  const r = l.rot ?? [0, 0, 0];
  group.rotation.set(r[0] * Math.PI / 180, r[1] * Math.PI / 180, r[2] * Math.PI / 180, "XYZ");
  group.position.set(l.pos[0], l.pos[1], l.pos[2]);
  return { object: group, pos: l.pos, rot: l.rot ?? [0, 0, 0], size: null, kind: "light" };
}

/** A door that requires nothing: a dashed outline, since the game builds nothing for it. */
export function doorMarker(d: FacilityDoor): Marker {
  const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(...d.size));
  const lines = new THREE.LineSegments(edges, new THREE.LineDashedMaterial({ color: DOOR_COLOUR, dashSize: 0.12, gapSize: 0.08 }));
  lines.computeLineDistances();
  lines.position.set(d.pos[0], d.pos[1], d.pos[2]);
  return { object: lines, pos: d.pos, rot: [0, 0, 0], size: d.size, kind: "door" };
}

export function markerFor(kind: "start" | "bench" | "light" | "door", entry: BenchDef | FacilityLight | FacilityDoor | { pos: Vec3; yaw: number }): Marker {
  if (kind === "start") return startMarker(entry as { pos: Vec3; yaw: number });
  if (kind === "bench") return benchMarker(entry as BenchDef);
  if (kind === "light") return lightMarker(entry as FacilityLight);
  return doorMarker(entry as FacilityDoor);
}
