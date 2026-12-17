// Tensile rig: a bench-top universal testing machine built from three.js
// primitives, the same way the other machines are (units are voxels; the
// parent group in index.ts scales voxels to metres). Layout chosen: a fixed
// top crosshead on two round columns (lead screws) and a screw-driven moving
// crosshead that carries the load cell and the top grip. The base housing is
// the drive; the fixed lower crosshead on it holds the bottom grip.
//
// Motion: update(topY, bottomY) places the top grip, the moving crosshead and
// its collars so the top grip's centre sits at (topY - bottomY) + gripBaseY
// (the pulled rows ride up, the held rows do not move). The extensometer's
// upper arm follows the pulled rows, its lower arm the held rows. Allocation
// free per frame: update only writes positions.
import * as THREE from "three";
import { bolts, controlBox, footedBase, paint, roundedBox } from "./parts";

const steel = paint("frame");
const dark = paint("dark");
const body = paint("body");
const jaw = new THREE.MeshStandardMaterial({ color: "#8a9099", roughness: 0.45, metalness: 0.7 });
const cell = new THREE.MeshStandardMaterial({ color: "#b8863b", roughness: 0.5, metalness: 0.6 });
const accent = new THREE.MeshStandardMaterial({ color: "#3f7fd0", roughness: 0.5 });

const box = roundedBox;

// Column (lead screw) radius and the wedge-grip parts (all voxels).
const COL_R = 0.55;
const JAW_T = 0.9;   // jaw thickness in x (inner face presses the specimen side)
const BODY_T = 1.0;  // grip body outside each jaw
const STUD = 0.8;    // stud between a grip and the crosshead/load cell it hangs from

export interface TensileRig {
  group: THREE.Group;
  /** How far the view lifts the specimen off the bench so the lower crosshead
   *  sits under it: set mesh.position.y to this (voxels). */
  specimenLift: number;
  /** Height of the whole rig in voxels (base bottom at 0 to the top crosshead). */
  rigHeight: number;
  /** Cross-section centre of the specimen in the rig's x (voxels). */
  cx: number;
  /** Grip-end cross-section extents the jaws clamp (voxels). */
  width: number;
  depth: number;
  /** Inspection handles for the tests. */
  topGrip: THREE.Group;
  bottomGrip: THREE.Group;
  crosshead: THREE.Group;
  topJawL: THREE.Mesh;
  topJawR: THREE.Mesh;
  bottomJawL: THREE.Mesh;
  bottomJawR: THREE.Mesh;
  extensometer: THREE.Group;
  /** Mean-y of the pulled rows (group 2) and held rows (group 1), voxels. */
  update(topY: number, bottomY: number): void;
  dispose(): void;
}

export function createTensileRig(opts: {
  length: number; // gauge length in voxels
  width: number;  // grip-end cross-section in x (voxels)
  depth: number;  // grip-end cross-section in z (voxels)
  grip: number;   // rows of voxels each grip holds
  maxStrain?: number; // furthest strain the run pulls to (Experiment.maxStrain); default 0.5
}): TensileRig {
  const { length, width, depth, grip } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cx = (width - 1) / 2;
  const cz = (depth - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };

  // Proportions sized from the specimen so the rig stays within ~2.2 length.
  const baseH = Math.max(3, Math.min(length * 0.22, grip * 3));
  const lowerCH = 1.0;   // fixed lower crosshead thickness
  const colInset = width / 2 + JAW_T + BODY_T + 0.5; // column centre offset from cx
  const baseSpanX = colInset * 2 + 2.5;
  const baseSpanZ = depth + 3;
  const loadH = 1.4;     // load cell cylinder height
  const beamH = 1.0;     // crosshead beam thickness
  const crossOff = grip / 2 + STUD + loadH + beamH / 2; // top grip centre to crosshead centre
  // Headroom above the moving crosshead: as far as the run pulls
  // (Experiment.maxStrain), plus a little clearance.
  const travel = length * (opts.maxStrain ?? 0.5) + 2;
  const gripBaseY = baseH + lowerCH + STUD + grip / 2;   // bottom grip centre y
  const topRestY = gripBaseY + length + grip;             // top grip centre at rest
  const fixedTopY = topRestY + crossOff + beamH / 2 + travel; // underside of the top crosshead
  const topCrossTop = fixedTopY + 1.2;
  const rigHeight = topCrossTop;

  // Base housing (the drive) and the fixed lower crosshead on it.
  // Pieces that are groups of meshes (footed base, bolts, control box).
  const addGroup = (g: THREE.Group, x: number, y: number, z: number) => {
    g.position.set(x, y, z);
    group.add(g);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) pieces.push(o as THREE.Mesh); });
  };
  addGroup(footedBase(baseSpanX, baseH, baseSpanZ, body), cx, baseH / 2, cz);
  add(box(baseSpanX, 0.7, 0.9, dark), cx, baseH * 0.5, cz + baseSpanZ / 2 - 0.2); // drive panel
  add(box(baseSpanX - 1.2, lowerCH, baseSpanZ - 1.0, steel), cx, baseH + lowerCH / 2, cz);
  // Two round columns (lead screws) from the base to the fixed top crosshead.
  const colH = fixedTopY - baseH;
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(COL_R, COL_R, colH, 16), steel);
    add(c, cx + s * colInset, baseH + colH / 2, cz);
  }
  // Fixed top crosshead.
  add(box(baseSpanX, 1.2, depth + 2, body), cx, fixedTopY + 0.6, cz);
  addGroup(bolts(baseSpanX, 1.2), cx, fixedTopY + 0.6, cz + (depth + 2) / 2);
  // Control box on the base, outside the right column.
  const panel = controlBox(length);
  addGroup(panel.group, cx + colInset + COL_R + panel.width / 2 + 0.1, baseH, cz + baseSpanZ / 2 - panel.depth / 2 - 0.5);

  // Wedge-grip factory: a body on each side, a jaw inboard of it, a shank.
  function buildGrip(top: boolean): { g: THREE.Group; jl: THREE.Mesh; jr: THREE.Mesh } {
    const g = new THREE.Group();
    const h = grip + 0.4;
    const jl = box(JAW_T, h, depth + 0.6, jaw);
    jl.position.set(cx - width / 2 - JAW_T / 2, 0, cz);
    const jr = box(JAW_T, h, depth + 0.6, jaw);
    jr.position.set(cx + width / 2 + JAW_T / 2, 0, cz);
    const bl = box(BODY_T, h + 0.5, depth + 0.8, dark);
    bl.position.set(cx - width / 2 - JAW_T - BODY_T / 2, 0, cz);
    const br = box(BODY_T, h + 0.5, depth + 0.8, dark);
    br.position.set(cx + width / 2 + JAW_T + BODY_T / 2, 0, cz);
    g.add(jl, jr, bl, br);
    pieces.push(jl, jr, bl, br);
    // Shank: up to the load cell (top) or down to the lower crosshead (bottom).
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, STUD, 12), steel);
    shank.position.set(cx, (top ? 1 : -1) * (grip / 2 + STUD / 2), cz);
    g.add(shank);
    pieces.push(shank);
    return { g, jl, jr };
  }

  // Bottom grip: fixed, holds the held rows (group 1).
  const bot = buildGrip(false);
  bot.g.position.set(0, gripBaseY, 0);
  group.add(bot.g);
  pieces.push();

  // Top grip: follows the pulled rows (group 2).
  const topGrip = new THREE.Group();
  const tg = buildGrip(true);
  topGrip.add(tg.g);
  topGrip.position.set(0, topRestY, 0);
  group.add(topGrip);

  // Moving crosshead: beam, two collars around the columns, load cell under it.
  const crosshead = new THREE.Group();
  const beam = box(baseSpanX - 0.6, beamH, depth + 1.6, steel);
  crosshead.add(beam); pieces.push(beam);
  for (const s of [-1, 1]) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(COL_R * 1.7, COL_R * 1.7, 1.1, 16), dark);
    collar.position.set(cx + s * colInset, 0, cz);
    crosshead.add(collar); pieces.push(collar);
  }
  const loadCell = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, loadH, 16), cell);
  loadCell.position.set(cx, -(beamH / 2 + loadH / 2), cz);
  crosshead.add(loadCell); pieces.push(loadCell);
  crosshead.position.set(0, topRestY + crossOff, 0);
  group.add(crosshead);

  // Optional clip-on extensometer on the gauge length: a body on the front
  // (z+) face with an arm to the pulled rows and one to the held rows.
  const extBody = box(width * 0.5, 0.7, 0.4, accent);
  const extUp = box(0.3, 1, 0.3, steel);
  const extDown = box(0.3, 1, 0.3, steel);
  const extens = new THREE.Group();
  extens.add(extBody, extUp, extDown);
  pieces.push(extBody, extUp, extDown);
  group.add(extens);
  const extZ = cz + depth / 2 + 0.3;
  // Gauge marks a quarter of the way in from each grip.
  const extTopRest = gripBaseY + grip / 2 + length * 0.75;
  const extBotRest = gripBaseY + grip / 2 + length * 0.25;

  function update(topY: number, bottomY: number) {
    const shift = topY - bottomY; // live distance between the grip centres
    const topG = gripBaseY + shift;
    topGrip.position.y = topG;
    crosshead.position.y = topG + crossOff;
    // The extensometer bridges the gauge: its ends ride the two gauge marks.
    // Stretch spread evenly along the gauge moves each mark by its share.
    const stretch = shift - (length + grip);
    const upper = extTopRest + stretch * 0.75;
    const lower = extBotRest + stretch * 0.25;
    const mid = (upper + lower) / 2;
    extens.position.set(0, mid, extZ);
    extUp.position.set(0, (upper - mid), 0);
    extDown.position.set(0, (lower - mid), 0);
  }
  update(length + grip, (grip - 1) / 2);

  return {
    group,
    specimenLift: gripBaseY - (grip - 1) / 2, // put the held rows' centre at gripBaseY
    rigHeight, cx, width, depth,
    topGrip, bottomGrip: bot.g, crosshead,
    topJawL: tg.jl, topJawR: tg.jr,
    bottomJawL: bot.jl, bottomJawR: bot.jr,
    extensometer: extens,
    update,
    dispose() { for (const p of pieces) p.geometry.dispose(); },
  };
}
