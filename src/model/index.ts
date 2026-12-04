import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";
import { USDLoader } from "three/examples/jsm/loaders/USDLoader.js";
import type { Facility, FacilityModel } from "../core/types";

// Models made in CAD (P9): a building exported from Fusion, placed in a
// room. Parsing, a cache by file, placing (units, up axis, turn) and the
// triangles for the collider. No DOM except fetch in loadModel.

/** File extensions the loader reads. */
export const MODEL_FORMATS = ["obj", "stl", "glb", "gltf", "fbx", "3mf", "usdz"] as const;

export function modelFormat(file: string): (typeof MODEL_FORMATS)[number] | null {
  const ext = file.split(".").pop()?.toLowerCase() ?? "";
  return (MODEL_FORMATS as readonly string[]).includes(ext) ? (ext as (typeof MODEL_FORMATS)[number]) : null;
}

/** Parse a model file's bytes into a three.js object, in the file's own
 *  units and axes. */
export async function parseModel(file: string, data: ArrayBuffer): Promise<THREE.Object3D> {
  const fmt = modelFormat(file);
  switch (fmt) {
    case "obj": return new OBJLoader().parse(new TextDecoder().decode(data));
    case "stl": {
      const geo = new STLLoader().parse(data);
      return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb8b8b8 }));
    }
    case "glb":
    case "gltf": {
      const gltf = await new GLTFLoader().parseAsync(data, "");
      return gltf.scene;
    }
    case "fbx": return new FBXLoader().parse(data, "");
    case "3mf": return new ThreeMFLoader().parse(data);
    case "usdz": return new USDLoader().parse(data);
    default: throw new Error(`${file}: not a model file (${MODEL_FORMATS.join(", ")})`);
  }
}

const cache = new Map<string, THREE.Object3D>();
const pending = new Map<string, Promise<THREE.Object3D>>();
const failed = new Map<string, string>();

/** Why a file failed to load, or null (loaded, loading, or never asked). */
export function modelError(file: string): string | null {
  return failed.get(file) ?? null;
}

/** A loaded model, or null while it loads or if it failed. */
export function modelReady(file: string): THREE.Object3D | null {
  return cache.get(file) ?? null;
}

/** Use these bytes for a file (the editor's file picker, before the file
 *  is copied into public/models/). */
export async function registerModel(file: string, data: ArrayBuffer): Promise<THREE.Object3D> {
  const obj = await parseModel(file, data);
  cache.set(file, obj);
  failed.delete(file);
  return obj;
}

/** Fetch and parse public/<file> once. */
export function loadModel(file: string): Promise<THREE.Object3D> {
  const have = cache.get(file);
  if (have) return Promise.resolve(have);
  let p = pending.get(file);
  if (!p) {
    p = fetch(import.meta.env.BASE_URL + file)
      .then((r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status} (copy it into public/${file})`);
        return r.arrayBuffer();
      })
      .then((buf) => registerModel(file, buf))
      .catch((e: Error) => { failed.set(file, e.message); throw e; })
      .finally(() => pending.delete(file));
    pending.set(file, p);
  }
  return p;
}

/** Load every model a room names. Failures are returned, not thrown, so a
 *  missing file leaves the rest of the room usable. */
export async function preloadModels(f: Facility): Promise<string[]> {
  const errors: string[] = [];
  await Promise.all((f.models ?? []).map((m) => loadModel(m.file).catch((e: Error) => { errors.push(e.message); })));
  return errors;
}

/** The model's placement as one matrix: file units and axes to metres and
 *  Y up, then turned and moved. */
export function modelMatrix(m: FacilityModel): THREE.Matrix4 {
  const s = m.scale ?? 1;
  const up = m.upAxis === "z" ? new THREE.Matrix4().makeRotationX(-Math.PI / 2) : new THREE.Matrix4();
  return new THREE.Matrix4()
    .makeTranslation(m.pos[0], m.pos[1], m.pos[2])
    .multiply(new THREE.Matrix4().makeRotationY(((m.rotY ?? 0) * Math.PI) / 180))
    .multiply(up)
    .multiply(new THREE.Matrix4().makeScale(s, s, s));
}

/** A placed copy of a loaded model, sharing its geometry and materials. */
export function placeModel(src: THREE.Object3D, m: FacilityModel): THREE.Object3D {
  const holder = new THREE.Group();
  holder.add(src.clone());
  holder.matrixAutoUpdate = false;
  holder.matrix.copy(modelMatrix(m));
  holder.updateMatrixWorld(true);
  return holder;
}

/** Every triangle of an object's meshes in its parent's frame (world, for a
 *  placed model with no parent), for a trimesh collider. */
export function modelTriangles(obj: THREE.Object3D): { vertices: Float32Array; indices: Uint32Array } {
  obj.updateMatrixWorld(true);
  const verts: number[] = [];
  const v = new THREE.Vector3();
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute("position");
    if (!pos) return;
    const index = mesh.geometry.getIndex();
    const n = index ? index.count : pos.count;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      verts.push(v.x, v.y, v.z);
    }
  });
  const indices = new Uint32Array(verts.length / 3);
  for (let i = 0; i < indices.length; i++) indices[i] = i;
  return { vertices: new Float32Array(verts), indices };
}

/** What the editor shows about a placed model. */
export interface ModelReport {
  triangles: number;
  /** Placed size, metres (x, y, z). */
  size: [number, number, number];
}

export function modelReport(src: THREE.Object3D, m: FacilityModel): ModelReport {
  const placed = placeModel(src, m);
  const size = new THREE.Box3().setFromObject(placed).getSize(new THREE.Vector3());
  return { triangles: modelTriangles(placed).indices.length / 3, size: [size.x, size.y, size.z] };
}
