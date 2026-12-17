import * as THREE from "three";
import type { RigView } from "../core/types";
import type { Lattice } from "../sim/lattice";
import { materialById } from "../sim/materials";
import { finishMaterial } from "../render/voxels";

// A rig nobody is using: the live view frozen into one mesh, with only the
// cube faces that can be seen. Twenty benches of these cost less to draw
// than one live rig. Parts with a look of their own (see-through, glowing)
// keep their materials.

const { mat: stillMat } = finishMaterial({ vertexColors: true });
const { mat: clearMat } = finishMaterial({ vertexColors: true, transparent: true });

interface Bucket { pos: number[]; norm: number[]; col: number[]; fin: number[]; index: number[] }
const bucket = (): Bucket => ({ pos: [], norm: [], col: [], fin: [], index: [] });

// The box faces in the lattice's neighbour order (+x -x +y -y +z -z), each
// as its normal and four corners, counterclockwise from outside.
const FACES: { n: THREE.Vector3; corners: THREE.Vector3[] }[] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
].map((a) => {
  const n = new THREE.Vector3(...a);
  const u = new THREE.Vector3(a[1], a[2], a[0]); // any axis across it
  const v = n.clone().cross(u);
  const at = (i: number, j: number) => n.clone().addScaledVector(u, i).addScaledVector(v, j).multiplyScalar(0.5);
  return { n, corners: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)] };
});

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _c = new THREE.Color();

function addVoxels(solid: Bucket, clear: Bucket, mesh: THREE.InstancedMesh, L: Lattice) {
  const m = new THREE.Matrix4();
  for (let i = 0; i < L.n; i++) {
    mesh.getMatrixAt(i, _m);
    if (_m.determinant() === 0) continue; // not drawn
    m.multiplyMatrices(mesh.matrixWorld, _m);
    _n.getNormalMatrix(m);
    mesh.getColorAt(i, _c);
    const f = materialById(L.nodeU[i * 4]!).finish;
    const out = f[2] < 1 ? clear : solid;
    for (let s = 0; s < 6; s++) {
      const j = L.nbr[i * 18 + s]!;
      // A neighbour covers it, unless it is a solid face seen through a clear one.
      if (j >= 0 && (out === clear || materialById(L.nodeU[j * 4]!).finish[2] === 1)) continue;
      const face = FACES[s]!;
      const at = out.pos.length / 3;
      const n = _v.copy(face.n).applyMatrix3(_n).normalize().toArray();
      for (const corner of face.corners) {
        out.pos.push(..._v.copy(corner).applyMatrix4(m).toArray());
        out.norm.push(...n);
        out.col.push(_c.r, _c.g, _c.b);
        out.fin.push(...f);
      }
      out.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }
  }
}

function addMesh(out: Bucket, mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial) {
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position"), norm = geo.getAttribute("normal");
  const at = out.pos.length / 3;
  _n.getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < pos.count; i++) {
    out.pos.push(..._v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray());
    out.norm.push(..._v.fromBufferAttribute(norm, i).applyMatrix3(_n).normalize().toArray());
    out.col.push(mat.color.r, mat.color.g, mat.color.b);
    out.fin.push(mat.roughness, mat.metalness, 1);
  }
  const count = geo.index ? geo.index.count : pos.count;
  for (let i = 0; i < count; i++) out.index.push(at + (geo.index ? geo.index.getX(i) : i));
}

function build(b: Bucket, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.norm, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
  geo.setAttribute("aFinish", new THREE.Float32BufferAttribute(b.fin, 3));
  geo.setIndex(b.index);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = !mat.transparent;
  return mesh;
}

/** Freezes a view that has not been placed yet. The view can be disposed of
 *  straight after. */
export function stillRig(view: RigView, L: Lattice): THREE.Group {
  view.group.updateMatrixWorld(true);
  const solid = bucket(), clear = bucket();
  const own = new Map<THREE.Material, Bucket>();
  view.group.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh === view.voxels) { addVoxels(solid, clear, mesh as THREE.InstancedMesh, L); return; }
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) return; // dust and pouring: none yet
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const plain = mat.isMeshStandardMaterial && !mat.transparent && mat.side === THREE.FrontSide
      && mat.emissive.getHex() === 0;
    if (plain) { addMesh(solid, mesh, mat); return; }
    let b = own.get(mat);
    if (!b) own.set(mat, (b = bucket()));
    addMesh(b, mesh, mat);
  });
  const group = new THREE.Group();
  group.add(build(solid, stillMat));
  if (clear.index.length) group.add(build(clear, clearMat));
  // Copies: the view disposes of its own materials.
  for (const [mat, b] of own) group.add(build(b, mat.clone()));
  return group;
}
