import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";
import { USDLoader } from "three/examples/jsm/loaders/USDLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Facility, FacilityModel } from "../core/types";

// Models made in CAD (P9): a building exported from Fusion, placed in a
// room. Parsing, a cache by file, placing (units, up axis, turn) and the
// triangles for the collider. No DOM except fetch in loadModel.

/** File extensions the loader reads. */
export const MODEL_FORMATS = ["obj", "stl", "glb", "gltf", "fbx", "3mf", "usdz"] as const;

/** Largest file we will load; bigger files fail with a plain reason. */
export const MODEL_MAX_TRIANGLES = 500000;

export function modelFormat(file: string): (typeof MODEL_FORMATS)[number] | null {
  const ext = file.split(".").pop()?.toLowerCase() ?? "";
  return (MODEL_FORMATS as readonly string[]).includes(ext) ? (ext as (typeof MODEL_FORMATS)[number]) : null;
}

// --- materials -----------------------------------------------------------

const DEFAULT_COLOR = 0xb8b8b8;

function firstMaterial(m: THREE.Material | THREE.Material[] | undefined): THREE.Material | null {
  if (!m) return null;
  return Array.isArray(m) ? m[0] ?? null : m;
}

/** MeshStandardMaterial that keeps the source colour, opacity and map. */
export function standardMaterial(m: THREE.Material | THREE.Material[] | undefined): THREE.MeshStandardMaterial {
  const src = firstMaterial(m) as THREE.MeshStandardMaterial & { map?: THREE.Texture | null; opacity?: number } | null;
  const opacity = src?.opacity ?? 1;
  const mat = new THREE.MeshStandardMaterial({
    color: src?.color ? src.color.clone() : DEFAULT_COLOR,
    map: src?.map ?? null,
    opacity,
    transparent: opacity < 1,
    side: src?.side ?? THREE.FrontSide,
    roughness: 0.85,
    metalness: 0.05,
  });
  return mat;
}

function materialKey(mat: THREE.MeshStandardMaterial): string {
  return [
    mat.color.getHexString(),
    mat.map?.uuid ?? "",
    mat.opacity.toFixed(3),
    mat.side,
  ].join("|");
}

// --- geometry merging ----------------------------------------------------

const KEEP_ATTRS = new Set(["position", "normal", "uv"]);

function normalizeGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const name of Object.keys(g.attributes)) {
    if (!KEEP_ATTRS.has(name)) g.deleteAttribute(name);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function mergeMeshes(meshes: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }[]): THREE.Object3D {
  // Match the attribute sets so mergeGeometries can combine them, then
  // build one mesh per material (a building with 500 parts draws in a few calls).
  const attributeSets = meshes.map(({ geo }) => Object.keys(geo.attributes).sort().join(","));
  const common = attributeSets.reduce((a, b) => {
    const sa = new Set(a.split(","));
    return b.split(",").filter((x) => sa.has(x)).sort().join(",");
  });
  const wanted = new Set(common ? common.split(",") : ["position"]);
  const byKey = new Map<string, { mat: THREE.MeshStandardMaterial; geos: THREE.BufferGeometry[] }>();
  for (const { geo, mat } of meshes) {
    for (const name of Object.keys(geo.attributes)) {
      if (!wanted.has(name)) geo.deleteAttribute(name);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const key = materialKey(mat);
    const group = byKey.get(key) ?? { mat, geos: [] };
    group.geos.push(geo);
    byKey.set(key, group);
  }
  const root = new THREE.Group();
  for (const { mat, geos } of byKey.values()) {
    const merged = mergeGeometries(geos, false);
    if (merged) {
      root.add(new THREE.Mesh(merged, mat));
    } else {
      for (const g of geos) root.add(new THREE.Mesh(g, mat));
    }
  }
  return root;
}

/** How many triangles an object has (headless, world frame). */
export function triangleCount(obj: THREE.Object3D): number {
  let n = 0;
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) n += mesh.geometry.getAttribute("position").count / 3;
  });
  return n;
}

/** Throw a plain reason when an object is over the triangle limit. */
export function assertTriangleLimit(triangles: number, file: string): void {
  if (triangles > MODEL_MAX_TRIANGLES) {
    throw new Error(`${file}: ${triangles} triangles (limit ${MODEL_MAX_TRIANGLES})`);
  }
}

// --- parsing ---------------------------------------------------------------

/** Parse a model file's bytes into a three.js object, in the file's own
 *  units and axes. mtlText is the companion .mtl file, when there is one. */
export async function parseModel(file: string, data: ArrayBuffer, mtlText?: string): Promise<THREE.Object3D> {
  const fmt = modelFormat(file);
  let root: THREE.Object3D;
  switch (fmt) {
    case "obj": {
      const loader = new OBJLoader();
      if (mtlText) loader.setMaterials(new MTLLoader().parse(mtlText, ""));
      root = loader.parse(new TextDecoder().decode(data));
      break;
    }
    case "stl": {
      const geo = new STLLoader().parse(data);
      root = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: DEFAULT_COLOR }));
      break;
    }
    case "glb":
    case "gltf": {
      const gltf = await new GLTFLoader().parseAsync(data, "");
      root = gltf.scene;
      break;
    }
    case "fbx": root = new FBXLoader().parse(data, ""); break;
    case "3mf": root = new ThreeMFLoader().parse(data); break;
    case "usdz": root = new USDLoader().parse(data); break;
    default: throw new Error(`${file}: not a model file (${MODEL_FORMATS.join(", ")})`);
  }
  root.updateMatrixWorld(true);
  const meshes: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // An OBJ with no MTL has no file colour: force the light grey default,
    // whatever the loader's white default material says.
    const mat = fmt === "obj" && mtlText === undefined ? standardMaterial(undefined) : standardMaterial(mesh.material);
    const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    meshes.push({ geo: normalizeGeometry(geo), mat });
  });
  if (meshes.length === 0) throw new Error(`${file}: no meshes found`);
  const merged = mergeMeshes(meshes);
  assertTriangleLimit(triangleCount(merged), file);
  return merged;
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
export async function registerModel(file: string, data: ArrayBuffer, mtlText?: string): Promise<THREE.Object3D> {
  const obj = await parseModel(file, data, mtlText);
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
      .then(async (r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status} (copy it into public/${file})`);
        const buf = await r.arrayBuffer();
        let mtlText: string | undefined;
        if (modelFormat(file) === "obj") {
          const r2 = await fetch(import.meta.env.BASE_URL + file.replace(/\.obj$/i, ".mtl"));
          if (r2.ok) mtlText = await r2.text();
        }
        return registerModel(file, buf, mtlText);
      })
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

/** A units hint for a model placed at its current scale: when the placed
 *  model is over 200 m across it is probably millimetres or centimetres,
 *  and the hint picks the one that makes the largest side 2 to 200 m.
 *  Null when the model already fits. */
export function suggestScale(src: THREE.Object3D, m: FacilityModel): number | null {
  const placed = placeModel(src, m);
  const size = new THREE.Box3().setFromObject(placed).getSize(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z);
  if (largest >= 2 && largest <= 200) return null;
  if (largest > 200) {
    const s = m.scale ?? 1;
    const fileSize = largest / s;
    for (const candidate of [0.001, 0.01]) {
      const next = fileSize * candidate;
      if (next >= 2 && next <= 200) return candidate;
    }
  }
  return null;
}
