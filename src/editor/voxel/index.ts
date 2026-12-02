// Voxel paint tools: Paint, Erase, Bucket. Feature:
// - Paint: click a face to add one voxel one layer out from it.
// - Erase: click a face to remove the voxel behind it.
// - Bucket: click a face to repaint the connected same-material region.
// Every click is one undo step through editor.doc.

import * as THREE from "three";
import voxelsData from "../../../data/voxels.json";
import type { Facility, VoxelLayer, Vec3 } from "../../core/types";
import type { Editor, PickHit, Tool } from "../types";
import { addBox, removeBox, merge, materialAt, worldToVoxel, bucketFill } from "./fills";
import "./voxel.css";

interface VoxelMaterial { id: number; name: string; color: string }
const MATERIALS = (voxelsData.materials as VoxelMaterial[]).map((m) => ({ name: m.name, color: m.color }));

// Chosen paint material, kept in module state as the card says.
let paintMaterial = MATERIALS[0]?.name ?? "floor-concrete";
let picker: HTMLElement | null = null;
let pickerOwner: Tool | null = null;

/** The layer, creating one from the floor corner when the room has none.
 *  Called inside a doc edit. */
export function ensureLayer(facility: Facility): VoxelLayer {
  if (facility.voxels) return facility.voxels;
  const floor = facility.shell.find((s) => s.id === "floor") ?? facility.shell[0];
  if (!floor) throw new Error("no shell to start a voxel layer on");
  const size = 0.1;
  const origin: Vec3 = [
    floor.pos[0] - floor.size[0] / 2,
    floor.pos[1] + floor.size[1] / 2,
    floor.pos[2] - floor.size[2] / 2,
  ];
  facility.voxels = { size, origin, fills: [] };
  return facility.voxels;
}

function voxelBehind(layer: VoxelLayer, hit: PickHit): Vec3 {
  const eps = layer.size * 0.5;
  const p = new THREE.Vector3(hit.point.x - hit.normal.x * eps, hit.point.y - hit.normal.y * eps, hit.point.z - hit.normal.z * eps);
  return worldToVoxel(layer, [p.x, p.y, p.z]);
}

function voxelInFront(layer: VoxelLayer, hit: PickHit): Vec3 {
  const eps = layer.size * 0.5;
  const p = new THREE.Vector3(hit.point.x + hit.normal.x * eps, hit.point.y + hit.normal.y * eps, hit.point.z + hit.normal.z * eps);
  return worldToVoxel(layer, [p.x, p.y, p.z]);
}

function buildPicker(editor: Editor, owner: Tool): void {
  picker = document.createElement("div");
  picker.className = "voxel-picker";
  const host = document.getElementById("viewport");
  if (!host) return;
  host.append(picker);
  pickerOwner = owner;
  editor.on("tool", () => {
    if (editor.tool !== pickerOwner) {
      picker?.remove();
      picker = null;
      pickerOwner = null;
    }
  });
  refreshPicker();
}

function refreshPicker(): void {
  if (!picker) return;
  picker.replaceChildren();
  for (const m of MATERIALS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "voxel-swatch" + (m.name === paintMaterial ? " on" : "");
    b.style.background = m.color;
    b.title = m.name;
    b.setAttribute("aria-label", `Paint colour ${m.name}`);
    b.setAttribute("aria-pressed", String(m.name === paintMaterial));
    b.addEventListener("click", () => { paintMaterial = m.name; refreshPicker(); });
    picker.append(b);
  }
}

function ensurePicker(editor: Editor, owner: Tool): void {
  if (typeof document === "undefined") return; // headless tests
  if (picker && pickerOwner === owner) return;
  picker?.remove();
  buildPicker(editor, owner);
}

export function voxelTools(): Tool[] {
  const paint: Tool = {
    id: "voxel-paint",
    label: "Paint",
    hint: "Click a face to paint a voxel with the chosen material.",
    onHover(_hit, editor) { ensurePicker(editor, paint); },
    onPick(hit, editor) {
      ensurePicker(editor, paint);
      editor.doc.edit((f) => {
        const layer = ensureLayer(f);
        const v = voxelInFront(layer, hit);
        removeBox(layer, v, v); // painting over a voxel replaces it
        addBox(layer, v, v, paintMaterial);
        merge(layer);
      });
      editor.select([{ kind: "voxels", id: "voxels" }]);
    },
  };

  const erase: Tool = {
    id: "voxel-erase",
    label: "Erase",
    hint: "Click a face to remove the voxel behind it.",
    onPick(hit, editor) {
      editor.doc.edit((f) => {
        const layer = f.voxels;
        if (!layer) return;
        const v = voxelBehind(layer, hit);
        if (!materialAt(layer, v[0], v[1], v[2])) return;
        removeBox(layer, v, v);
        merge(layer);
      });
    },
  };

  const bucket: Tool = {
    id: "voxel-bucket",
    label: "Bucket",
    hint: "Click a voxel to repaint its connected same-material region.",
    onPick(hit, editor) {
      editor.doc.edit((f) => {
        const layer = f.voxels;
        if (!layer) return;
        const v = voxelBehind(layer, hit);
        bucketFill(layer, v, paintMaterial);
      });
      editor.select([{ kind: "voxels", id: "voxels" }]);
    },
  };

  return [paint, erase, bucket];
}
