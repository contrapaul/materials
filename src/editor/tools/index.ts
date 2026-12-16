import * as THREE from "three";
import { BENCH_KINDS, type BenchDef, type BenchKind, type FacilityLight, type Prim } from "../../core/types";
import type { PickHit, Tool } from "../types";
import {
  benchPlacement,
  doorPlacement,
  lightPos,
  sitOnSurface,
  snap,
} from "./place";
import { fitOpening } from "./fit";

// Place tools: prims (box, cylinder), benches, lights, doors, start.
// Every placement is one undo step and selects the new entry.

const PRIM_SIZE: [number, number, number] = [1, 1, 1];
const CYL_SIZE: [number, number, number] = [0.6, 1, 0.6];

function ghost(size: [number, number, number], colour = "#9ec7ff"): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size[0], size[1], size[2]),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  mesh.visible = false;
  return mesh;
}

function moveGhost(mesh: THREE.Object3D | undefined, visible: boolean) {
  if (mesh) mesh.visible = visible;
}

function placePrim(shape: "box" | "cylinder", size: [number, number, number]): Tool {
  const preview = ghost(size);
  if (shape === "cylinder") {
    preview.geometry.dispose();
    preview.geometry = new THREE.CylinderGeometry(size[0] / 2, size[0] / 2, size[1], 24);
  }
  const place = (hit: PickHit) => {
    const pos = sitOnSurface(hit.point, hit.normal, size);
    const prim: Prim = {
      id: "",
      shape,
      pos,
      size: [...size] as [number, number, number],
      colour: "#c9ccd0",
      behaviour: "solid",
    };
    return prim;
  };
  return {
    id: shape === "box" ? "place-box" : "place-cylinder",
    label: shape === "box" ? "Box" : "Cylinder",
    hint: `Click a surface to place a ${shape}.`,
    preview,
    onPick(hit, editor) {
      const prim = place(hit);
      prim.id = editor.doc.nextId("prim");
      const ref = editor.doc.add("prim", prim);
      editor.select([ref]);
    },
    onHover(hit, _editor) {
      if (!hit) return moveGhost(preview, false);
      preview.position.set(...place(hit).pos);
      moveGhost(preview, true);
    },
  };
}

const BENCH_LABELS: Record<BenchKind, string> = {
  tensile: "Tensile bench",
  press: "Press bench",
  impact: "Impact bench",
  hardness: "Hardness bench",
  scale: "Scale bench",
  furnace: "Furnace",
  expansion: "Expansion bench",
  hotplate: "Hot plate bench",
  multimeter: "Multimeter bench",
  testbed: "Test bed",
  drop: "Drop tower",
  container: "Container bench",
  layup: "Lay-up bench",
  smart: "Smart materials bench",
  projectile: "Projectile bench",
  bend: "Bending bench",
  mechanism: "Mechanisms bench",
  bridge: "Bridge scene",
  helmet: "Helmet scene",
  vehicle: "Vehicle scene",
  furniture: "Furniture scene",
};

function placeBench(kind: BenchKind): Tool {
  const preview = ghost([2.4, 0.9, 0.9], "#bfe3c0");
  // The bench faces the camera when the view passes hit.eye. Without it, it
  // faces the side the click normal points to; for floor clicks that falls
  // back to 0, the training room default: operator on the +z side.
  const at = (hit: PickHit) => {
    const hint = hit.eye
      ? { x: hit.eye.x, y: hit.point.y, z: hit.eye.z }
      : hit.normal.y > 0.5
      ? { x: hit.point.x, y: 0, z: hit.point.z + 1 }
      : { x: hit.point.x + hit.normal.x, y: hit.point.y, z: hit.point.z + hit.normal.z };
    return benchPlacement(hit.point, hit.normal, hint);
  };
  return {
    id: `place-${kind}-bench`,
    label: BENCH_LABELS[kind],
    hint: "Click the floor to place a bench.",
    preview,
    onPick(hit, editor) {
      const { facing, benchPos, topPrim } = at(hit);
      const benchId = editor.doc.nextId("bench");
      const ref = { kind: "bench" as const, id: benchId };
      editor.doc.edit((f) => {
        const bench: BenchDef = { id: benchId, kind, pos: benchPos, facing };
        (f.benches ??= []).push(bench);
        if (topPrim) {
          (f.prims ??= []).push({
            id: editor.doc.nextId("prim"),
            shape: "box",
            pos: topPrim.pos,
            size: topPrim.size,
            colour: "#3c4148",
            behaviour: "solid",
            surface: "laminate",
          });
        }
      });
      editor.select([ref]);
    },
    onHover(hit, _editor) {
      if (!hit) return moveGhost(preview, false);
      const { benchPos } = at(hit);
      preview.position.set(...benchPos);
      moveGhost(preview, true);
    },
  };
}

function placeLight(kind: "point" | "spot" | "rect"): Tool {
  const size: [number, number, number] = [0.3, 0.3, 0.3];
  const preview = ghost(size, "#fff3c4");
  const label = kind[0]!.toUpperCase() + kind.slice(1);
  const make = (hit: PickHit): FacilityLight => {
    const pos = lightPos(hit.point, hit.normal);
    const base = { id: "", kind, pos, colour: "#fff2dd", range: 9 } as FacilityLight;
    if (kind === "rect") { base.intensity = 6; base.range = 6; base.rectSize = [2.2, 1.2]; }
    else if (kind === "spot") { base.intensity = 30; }
    else { base.intensity = 14; }
    return base;
  };
  return {
    id: `place-${kind}-light`,
    label: `${label} light`,
    hint: `Click a surface to place a ${kind} light.`,
    preview,
    onPick(hit, editor) {
      const light = make(hit);
      light.id = editor.doc.nextId("light");
      const ref = editor.doc.add("light", light);
      editor.select([ref]);
    },
    onHover(hit, _editor) {
      if (!hit) return moveGhost(preview, false);
      preview.position.set(...make(hit).pos);
      moveGhost(preview, true);
    },
  };
}

function placeDoor(): Tool {
  const preview = ghost([1.0, 2.1, 0.2], "#ffc9c9");
  const geoX = new THREE.BoxGeometry(0.2, 2.1, 1.0);
  const geoZ = new THREE.BoxGeometry(1.0, 2.1, 0.2);
  const make = (hit: PickHit) => doorPlacement(hit.point, hit.normal);
  return {
    id: "place-door",
    label: "Door",
    hint: "Click a wall to place a door.",
    preview,
    onPick(hit, editor) {
      const { pos, size } = make(hit);
      const ref = editor.doc.add("door", { id: editor.doc.nextId("door"), pos, size, requires: [] } as never);
      editor.select([ref]);
    },
    onHover(hit, _editor) {
      if (!hit) return moveGhost(preview, false);
      const { pos, size } = make(hit);
      preview.geometry = size[0] < size[2] ? geoX : geoZ;
      preview.position.set(...pos);
      moveGhost(preview, true);
    },
  };
}

function placeFitDoor(): Tool {
  const preview = ghost([0.2, 2.1, 1.0], "#c9e7ff");
  const make = (hit: PickHit) => {
    if (!hit.cast) return null;
    const cast = (origin: [number, number, number], dir: [number, number, number], max: number) =>
      hit.cast!(new THREE.Vector3(...origin), new THREE.Vector3(...dir), max);
    // The search starts 1 m above the floor: up from a floor click, or from
    // the floor under a click on a wall or jamb.
    const p = hit.point.clone();
    if (hit.normal.y < 0.7) {
      p.addScaledVector(hit.normal, 0.05);
      const down = hit.cast(p, new THREE.Vector3(0, -1, 0), 5);
      if (down === null) return null;
      p.y -= down;
    }
    return fitOpening([p.x, p.y + 1, p.z], cast);
  };
  return {
    id: "place-fit-door",
    label: "Fit door",
    hint: "Click inside a doorway to fit a door to it.",
    preview,
    onPick(hit, editor) {
      const r = make(hit);
      if (!r) return;
      const ref = editor.doc.add("door", { id: editor.doc.nextId("door"), pos: r.pos, size: r.size, requires: [] } as never);
      editor.select([ref]);
    },
    onHover(hit, _editor) {
      if (!hit || !hit.cast) return moveGhost(preview, false);
      const r = make(hit);
      if (!r) return moveGhost(preview, false);
      preview.geometry.dispose();
      preview.geometry = new THREE.BoxGeometry(r.size[0], r.size[1], r.size[2]);
      preview.position.set(...r.pos);
      moveGhost(preview, true);
    },
  };
}

function placeStart(): Tool {
  const preview = ghost([0.3, 0.05, 0.3], "#c9f0d0");
  return {
    id: "place-start",
    label: "Start",
    hint: "Click the floor to move the player start.",
    preview,
    onPick(hit, editor) {
      editor.doc.change(
        { kind: "start", id: "start" },
        { pos: [snap(hit.point.x), 0, snap(hit.point.z)] },
      );
      editor.select([{ kind: "start", id: "start" }]);
    },
    onHover(hit, _editor) {
      if (!hit) return moveGhost(preview, false);
      preview.position.set(snap(hit.point.x), 0.03, snap(hit.point.z));
      moveGhost(preview, true);
    },
  };
}

export function placeTools(): Tool[] {
  return [
    placePrim("box", PRIM_SIZE),
    placePrim("cylinder", CYL_SIZE),
    ...BENCH_KINDS.map(placeBench),
    placeLight("point"),
    placeLight("spot"),
    placeLight("rect"),
    placeDoor(),
    placeFitDoor(),
    placeStart(),
  ];
}
