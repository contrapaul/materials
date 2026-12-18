import * as THREE from "three";
import surfaceData from "../../data/surfaces.json";
import { LAB_PAINTERS } from "./painters-lab";

// Procedural canvas surfaces: one canvas per surface, greys so the thing's
// colour tints them (material.color multiplies). Drawing is a pure function
// over an ImageData-like array, so it is testable headless; the canvas
// wrapper is tiny. One texture per surface, one material per (surface, colour).

export interface SurfaceSpec {
  label: string;
  /** Metres one repeat of the texture covers. */
  scale: number;
  /** Texture keeps its real size on a box (boxGeometry below). */
  metres?: boolean;
  /** 0 mirror to 1 fully matt; 0.9 if left out. */
  roughness?: number;
  /** Share of the usual mirror reflection, 0 to 1; 1 if left out. */
  specular?: number;
  /** How tall the height map's relief reads, in texture-height units. */
  bump?: number;
  /** Lights itself: emissive strength, its own colour times this. */
  glow?: number;
}

export const SURFACES = (surfaceData as { surfaces: Record<string, SurfaceSpec> }).surfaces;
export const SURFACE_NAMES = Object.keys(SURFACES);

export function isSurface(name: string): boolean {
  return Object.hasOwn(SURFACES, name);
}

export const SURFACE_SIZE = 256;

/** An ImageData-like array: width, height and RGBA bytes. */
export interface CanvasImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** The three greys one painter draws in a single pass: the colour image, the
 *  height (128 flat, higher raised) and the roughness (255 the surface's own,
 *  lower shinier). All are the same size and tile. */
export interface SurfaceMaps {
  colour: CanvasImage;
  height: CanvasImage;
  rough: CanvasImage;
}

/** A tiny seeded PRNG (mulberry32). No Math.random anywhere here. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashName(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function newImage(w: number, h: number): CanvasImage {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
}

const PAINTERS: Record<string, (maps: SurfaceMaps, rng: () => number) => void> = { ...LAB_PAINTERS };

/** Draws one surface's colour, height and roughness maps. Same surface and
 *  size always give the same bytes (the PRNG seed is a hash of the name), and
 *  the three maps line up because one painter pass and one rng draw them all.
 *  Returns null for unknown names. */
export function drawSurfaceMaps(name: string, size = SURFACE_SIZE): SurfaceMaps | null {
  const paint = PAINTERS[name];
  if (!paint) return null;
  const maps: SurfaceMaps = {
    colour: newImage(size, size),
    height: newImage(size, size),
    rough: newImage(size, size),
  };
  paint(maps, prng(hashName(name)));
  return maps;
}

/** Draws one surface's colour texture. Kept for old callers and tests. */
export function drawSurface(name: string, size = SURFACE_SIZE): CanvasImage | null {
  return drawSurfaceMaps(name, size)?.colour ?? null;
}

const texCache = new Map<string, THREE.CanvasTexture>();

/** A canvas texture from an ImageData-like array, or null headless. Mipmaps
 *  stay on and anisotropy is up so walking past a wall does not shimmer. */
function canvasTexture(img: CanvasImage, srgb: boolean, key: string): THREE.CanvasTexture | null {
  let tex = texCache.get(key);
  if (tex) return tex;
  // Headless (tests): no canvas. The material falls back to plain colour.
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const image = ctx.createImageData(img.width, img.height);
  image.data.set(img.data);
  ctx.putImageData(image, 0, 0);
  tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  texCache.set(key, tex);
  return tex;
}

export function surfaceTexture(name: string, size = SURFACE_SIZE): THREE.CanvasTexture | null {
  if (!PAINTERS[name]) return null;
  return canvasTexture(cachedMaps(name, size)!.colour, true, `colour|${name}|${size}`);
}

const mapCache = new Map<string, SurfaceMaps | null>();

/** One painter pass per surface and size, shared by the bump and rough maps. */
function cachedMaps(name: string, size: number): SurfaceMaps | null {
  const key = `${name}|${size}`;
  if (!mapCache.has(key)) mapCache.set(key, drawSurfaceMaps(name, size));
  return mapCache.get(key)!;
}

/** The height map, in linear colour space: it carries shape, not colour. */
function bumpTexture(name: string, size = SURFACE_SIZE): THREE.CanvasTexture | null {
  const maps = cachedMaps(name, size);
  if (!maps) return null;
  return canvasTexture(maps.height, false, `height|${name}|${size}`);
}

/** The roughness map, in linear colour space. Three reads the green channel,
 *  so the painter writes a grey. */
function roughTexture(name: string, size = SURFACE_SIZE): THREE.CanvasTexture | null {
  const maps = cachedMaps(name, size);
  if (!maps) return null;
  return canvasTexture(maps.rough, false, `rough|${name}|${size}`);
}

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** A material for a surface tinted by a colour. Unknown or omitted surface:
 *  plain colour. Callers may share the result; do not mutate it. */
export function surfaceMaterial(surface: string | undefined, colour: string | number): THREE.MeshStandardMaterial {
  const key = `${surface ?? "plain"}|${colour}`;
  let m = cache.get(key);
  if (!m) {
    const spec = surface ? SURFACES[surface] : undefined;
    const map = surface && spec ? surfaceTexture(surface) : null;
    const bumpMap = surface && spec ? bumpTexture(surface) : null;
    const roughnessMap = surface && spec ? roughTexture(surface) : null;
    const look = {
      color: colour,
      roughness: spec?.roughness ?? 0.9,
      ...(map ? { map } : {}),
      ...(bumpMap ? { bumpMap, bumpScale: spec?.bump ?? 1.5 } : {}),
      ...(roughnessMap ? { roughnessMap } : {}),
      ...(spec?.glow ? { emissive: colour, emissiveIntensity: spec.glow, ...(map ? { emissiveMap: map } : {}) } : {}),
    };
    // Only the physical material can turn the mirror reflection down.
    m = spec?.specular === undefined
      ? new THREE.MeshStandardMaterial(look)
      : new THREE.MeshPhysicalMaterial({ ...look, specularIntensity: spec.specular });
    cache.set(key, m);
  }
  return m;
}

/** A box for a surface, its texture at real size if the surface asks. The
 *  sizes are the box's own, so wood grain turns with a turned box. */
export function boxGeometry(size: [number, number, number], surface: string | undefined): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(...size);
  const spec = surface ? SURFACES[surface] : undefined;
  return spec?.metres ? worldUVs(geo, new THREE.Matrix4(), spec.scale) : geo;
}

/** World-space UVs: box-projects every triangle on its dominant normal
 *  axis, divided by the surface's scale, so textures are the same size on
 *  a small box and a long wall and line up across neighbours. */
export function worldUVs(geometry: THREE.BufferGeometry, matrixWorld: THREE.Matrix4, scale = 1): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrixWorld);
  const worldPos = new Float32Array(pos.count * 3);
  const worldNormal = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(matrixWorld);
    worldPos[i * 3] = p.x; worldPos[i * 3 + 1] = p.y; worldPos[i * 3 + 2] = p.z;
    if (norm) {
      n.fromBufferAttribute(norm, i).applyMatrix3(normalMatrix).normalize();
      worldNormal[i * 3] = n.x; worldNormal[i * 3 + 1] = n.y; worldNormal[i * 3 + 2] = n.z;
    } else {
      worldNormal[i * 3] = 0; worldNormal[i * 3 + 1] = 1; worldNormal[i * 3 + 2] = 0;
    }
  }
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    const ax = Math.abs(worldNormal[i * 3]! + worldNormal[(i + 1) * 3]! + worldNormal[(i + 2) * 3]!) / 3;
    const ay = Math.abs(worldNormal[i * 3 + 1]! + worldNormal[(i + 1) * 3 + 1]! + worldNormal[(i + 2) * 3 + 1]!) / 3;
    const az = Math.abs(worldNormal[i * 3 + 2]! + worldNormal[(i + 1) * 3 + 2]! + worldNormal[(i + 2) * 3 + 2]!) / 3;
    let i0 = 0, i1 = 1;
    if (ax >= ay && ax >= az) { i0 = 1; i1 = 2; }
    else if (ay >= az) { i0 = 0; i1 = 2; }
    else { i0 = 0; i1 = 1; }
    for (let k = 0; k < 3; k++) {
      const v = (i + k) * 3;
      uv[(i + k) * 2] = worldPos[v + i0]! / scale;
      uv[(i + k) * 2 + 1] = worldPos[v + i1]! / scale;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}
