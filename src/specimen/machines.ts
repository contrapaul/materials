// Machines built from three.js primitives. Plain materials; the look role owns surfaces.
import * as THREE from "three";
import rigs from "../../data/rigs.json";

const steel = new THREE.MeshStandardMaterial({ color: "#5c636b", roughness: 0.6, metalness: 0.4 });
const dark = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

/** Press: a base, two columns and a beam around the block, and a platen on a
 *  ram that follows the block's top. Proportions are in rigs.json "press", as
 *  shares of the block's width, so every size of block gets the same frame. */
export function createPressMachine(opts: {
  size: number;   // block edge in lattice units (x and z)
  height: number; // block height in lattice units (y extent)
}): {
  group: THREE.Group;
  /** How far the view lifts the block so it stands on the base. */
  specimenLift: number;
  /** Puts the platen's underside at y, never above where it starts. */
  setPlaten(y: number): void;
  dispose(): void;
} {
  const { size, height } = opts;
  const p = rigs.press;
  const c = (size - 1) / 2;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (name: string, m: THREE.Mesh, x: number, y: number) => {
    m.name = name;
    m.position.set(x, y, c);
    group.add(m);
    pieces.push(m);
    return m;
  };
  const base = p.base * size, column = p.column * size, platenH = p.platen * size, beam = p.beam * size;
  const top = base + height;
  const beamY = top + platenH + p.headroom * size; // the beam's underside
  const side = (p.gap * size + column) / 2;
  const width = p.gap * size + 2 * column;
  add("press-base", box(width, base, p.depth * size, steel), c, base / 2);
  add("press-left", box(column, beamY - base, column, steel), c - side, (base + beamY) / 2);
  add("press-right", box(column, beamY - base, column, steel), c + side, (base + beamY) / 2);
  add("press-beam", box(width, beam, p.beamDepth * size, steel), c, beamY + beam / 2);
  const platen = add("press-platen", box(p.platenWidth * size, platenH, p.platenWidth * size, steel), c, top + platenH / 2);
  // Long enough to stay inside the beam at the press's full squash.
  const ramH = beamY - top + p.ramReach * height;
  const ram = add("press-ram", new THREE.Mesh(new THREE.CylinderGeometry(p.ram * size, p.ram * size, ramH, 20), steel), c, 0);
  const setPlaten = (y: number) => {
    const under = Math.min(y, top);
    platen.position.y = under + platenH / 2;
    ram.position.y = under + platenH + ramH / 2;
  };
  setPlaten(top);
  return {
    group, specimenLift: base + 0.5, setPlaten,
    dispose() { pieces.forEach((m) => m.geometry.dispose()); },
  };
}

/** Impact: a drop-weight tower. The bar rests on two tall anvils with room
 *  below it, and a striker on two guide rails follows the mean y of the
 *  group 2 nodes straight down, which is how the solver drives it. */
export function createImpactMachine(opts: {
  length: number;   // bar length in lattice units (x extent)
  depth: number;    // bar depth in lattice units (z extent)
  height: number;   // bar height in lattice units (y extent)
  supportXs: number[]; // lattice x positions of the two support lines
  strikerX: number; // lattice x of the striker's centre
  lift: number;     // lattice units the bar is raised above the base
}): {
  group: THREE.Group;
  striker: THREE.Group;
  dispose(): void;
} {
  const { length, depth, height, supportXs, strikerX, lift } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cz = (depth - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(length * 1.18, 0.14, depth * 2.2, dark), (length - 1) / 2, 0.07, cz); // base slab
  const anvilH = lift - 0.5 - 0.14; // from the base to the bar's underside
  for (const x of supportXs) add(box(1.15, anvilH, depth * 1.18, steel), x, 0.14 + anvilH / 2, cz);
  const top = lift + height + 9; // rails reach well above the striker's start
  for (const dz of [-1, 1]) {
    add(box(0.35, top, 0.35, steel), strikerX, top / 2, cz + dz * (depth / 2 + 0.6)); // guide rail
  }
  add(box(0.5, 0.4, depth + 1.9, steel), strikerX, top, cz); // top beam
  const striker = new THREE.Group();
  striker.position.set(strikerX, 0, cz);
  const edge = box(1.6, 0.3, depth * 1.1, steel); // the tup's striking edge, bottom at y 0
  edge.position.y = 0.15;
  const weight = box(2.2, 2.4, depth + 1.1, dark);
  weight.position.y = 0.3 + 1.2;
  striker.add(edge, weight);
  pieces.push(edge, weight);
  group.add(striker);
  return {
    group, striker,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Hardness: a small frame with a four-sided pointed indenter whose tip
 *  follows the mean y of the group 2 nodes, and a clamp plate at the bottom. */
export function createHardnessMachine(opts: {
  size: number;   // block edge in lattice units (x and z)
  height: number; // block height in lattice units (y extent)
}): {
  group: THREE.Group;
  indenter: THREE.Mesh;
  indenterH: number;
  /** Top of the clamp plate, where dust lands beside the block. */
  plateTop: number;
  dispose(): void;
} {
  const { size, height } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cz = (size - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(size * 1.5, 0.14, size * 1.5, dark), size / 2, 0.07, cz); // base slab
  add(box(size * 1.35, 0.12, size * 1.35, steel), size / 2, 0.18, cz); // clamp plate
  add(box(0.4, height * 1.6, 0.4, steel), size / 2, height * 0.8, -0.75); // pillar at the back
  add(box(size * 0.7, 0.35, 0.5, steel), size / 2, height * 1.5, 0); // head arm
  const indenterH = 1.4;
  const geo = new THREE.ConeGeometry(0.55, indenterH, 4);
  const indenter = new THREE.Mesh(geo, steel);
  indenter.rotation.x = Math.PI; // tip down
  group.add(indenter);
  pieces.push(indenter as THREE.Mesh);
  return {
    group, indenter, indenterH, plateTop: 0.24,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Scale: a flat pan with a box for a display. */
export function createScaleMachine(opts: {
  size: number; // cube edge in lattice units
}): { group: THREE.Group; dispose(): void } {
  const { size } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cz = (size - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(box(size * 1.4, 0.22, size * 1.4, steel), size / 2, 0.11, cz); // pan
  const postX = size + 0.9;
  add(box(0.35, 3.2, 0.35, steel), postX, 1.6, cz); // display post beside the cube
  const housing = box(2.0, 1.35, 0.3, dark);
  const housingY = 3.55;
  add(housing, postX, housingY, cz); // display housing
  const screen = box(1.5, 0.7, 0.06, new THREE.MeshStandardMaterial({ color: "#9fe8a0", emissive: "#3d7a3d", emissiveIntensity: 0.6 }));
  add(screen, postX, housingY, cz + 0.17);
  return {
    group,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

// P4 heat rigs: furnace, expansion, hotplate, multimeter. All built from
// three.js primitives; plain materials. Units are lattice units.

const steelThin = new THREE.MeshStandardMaterial({ color: "#5c636b", roughness: 0.55, metalness: 0.5 });
const darkPlate = new THREE.MeshStandardMaterial({ color: "#1d2024", roughness: 0.8 });
const blueBath = new THREE.MeshStandardMaterial({ color: "#3f7fd0", transparent: true, opacity: 0.45, roughness: 0.2 });
const insulator = new THREE.MeshStandardMaterial({ color: "#e8e2d2", roughness: 0.9 });

function matBox(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function disc(r: number, h: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), mat);
}

/** Furnace: box body with an open door (hinged at one side), a hearth plate
 *  the block sits on, and inner walls that glow with the block's surface
 *  temperature (the experiment does not expose its furnace air temperature). */
export function createFurnaceMachine(opts: { size: number }): {
  group: THREE.Group;
  hearthTop: number;
  glowMaterial: THREE.MeshStandardMaterial;
  dispose(): void;
} {
  const { size } = opts;
  const cz = (size - 1) / 2;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  const wall = 0.55;
  const base = size + 1.4;
  // base slab, back wall, side walls, top slab; front open with door
  add(matBox(base, 0.3, base, darkPlate), size / 2, 0.15, cz); // base
  const bodyH = size + 1.1;
  add(matBox(base, bodyH, wall, steelThin), size / 2, 0.3 + bodyH / 2, -wall / 2); // back
  add(matBox(wall, bodyH, base, steelThin), -wall / 2, 0.3 + bodyH / 2, cz); // left
  add(matBox(wall, bodyH, base, steelThin), size + 0.5 + wall / 2, 0.3 + bodyH / 2, cz); // right
  add(matBox(base, wall, base, steelThin), size / 2, 0.3 + bodyH + wall / 2, cz); // top
  // inner glow plates just inside the back and sides
  const glowMaterial = new THREE.MeshStandardMaterial({ color: "#241d18", emissive: "#000000", emissiveIntensity: 1, roughness: 0.9 });
  add(matBox(size + 0.6, bodyH - 0.4, 0.05, glowMaterial), size / 2, 0.3 + bodyH / 2, -wall + 0.03); // back glow
  add(matBox(0.05, bodyH - 0.4, size + 0.6, glowMaterial), 0.05, 0.3 + bodyH / 2, cz); // left glow
  add(matBox(0.05, bodyH - 0.4, size + 0.6, glowMaterial), size + 0.45, 0.3 + bodyH / 2, cz); // right glow
  // hearth plate; black iron
  add(matBox(size + 0.5, 0.14, size + 0.5, darkPlate), size / 2, 0.37, cz);
  // door standing open, hinged at the left edge
  const door = matBox(0.05, size + 0.6, size + 1.0, steelThin);
  door.position.set(-0.55, 0.3 + (size + 0.6) / 2, cz);
  door.rotation.y = -1.9;
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.28, 0, cz - (size + 1.0) / 2);
  doorPivot.add(door);
  door.position.set(0, 0.3 + (size + 0.6) / 2, (size + 1.0) / 2);
  group.add(doorPivot);
  pieces.push(door);
  return {
    group,
    hearthTop: 0.44,
    glowMaterial,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Expansion: a shallow translucent bath with the bar lying in it on two
 *  rollers, and a dial gauge at one end whose needle follows the bar's
 *  growth in mm (times the exaggeration control). */
export function createExpansionMachine(opts: { length: number; width: number }): {
  group: THREE.Group;
  needle: THREE.Mesh;
  dispose(): void;
} {
  const { length, width } = opts;
  const cz = (width - 1) / 2;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(matBox(length + 3.5, 0.12, width + 2.6, steelThin), length / 2, 0.06, cz); // base
  // bath: shallow translucent box
  const bathD = width + 1.8;
  const bath = matBox(length + 1.4, 0.65, bathD, blueBath);
  add(bath, length / 2, 0.46, cz);
  // two rollers (short cylinders) under the bar
  for (const rx of [length * 0.22, length * 0.78]) {
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, width + 1.2, 12), steelThin);
    roller.rotation.x = Math.PI / 2;
    add(roller, rx, 0.72, cz);
  }
  // dial gauge at one end (x = length + 1.4), upright facing the operator
  const dialX = length + 1.5;
  add(matBox(0.35, 1.6, 0.35, darkPlate), dialX, 0.9, cz); // post
  const dial = disc(0.75, 0.28, darkPlate);
  dial.rotation.x = Math.PI / 2;
  add(dial, dialX, 2.0, cz);
  const face = disc(0.62, 0.02, new THREE.MeshStandardMaterial({ color: "#f2efe6", roughness: 0.7 }));
  face.rotation.x = Math.PI / 2;
  add(face, dialX, 2.0, cz + 0.15);
  const needleGeo = new THREE.BoxGeometry(0.08, 0.5, 0.05);
  const needle = new THREE.Mesh(needleGeo, new THREE.MeshStandardMaterial({ color: "#c42b1c" }));
  needle.position.set(dialX, 2.0, cz + 0.19);
  needle.geometry.translate(0, 0.25, 0);
  group.add(needle);
  pieces.push(needle);
  return {
    group,
    needle,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Hotplate: a dark disc on a box under the bar, a cooling cap on top, and
 *  three thermometer clips at a quarter, half and three quarter height. */
export function createHotplateMachine(opts: { width: number; height: number }): {
  group: THREE.Group;
  dispose(): void;
} {
  const { width, height } = opts;
  const cz = (width - 1) / 2;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  const base = matBox(width + 2.2, 0.4, width + 2.2, steelThin);
  add(base, width / 2, 0.2, cz);
  const plate = disc(width * 0.62 + 0.5, 0.22, darkPlate);
  add(plate, width / 2, 0.51, cz);
  // cooling cap on top (water filled, drawn as a shallow box)
  const capH = 0.9;
  const cap = matBox(width + 0.9, capH, width + 0.9, new THREE.MeshStandardMaterial({ color: "#6f9bd0", roughness: 0.3, transparent: true, opacity: 0.85 }));
  add(cap, width / 2, height + 0.55 + capH / 2, cz);
  // three thermometer clips
  for (const f of [0.25, 0.5, 0.75]) {
    const y = 0.61 + (height - 0.6) * f;
    const clip = matBox(width + 0.35, 0.16, 0.16, darkPlate);
    add(clip, width / 2, y, -0.72);
    const stem = matBox(0.1, 0.5, 0.1, steelThin);
    add(stem, width / 2, y + 0.17, -0.82);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: "#e33b2b" }));
    add(bulb, width / 2, y + 0.42, -0.82);
  }
  return {
    group,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Multimeter: the bar lying on two insulating blocks, a probe at each end
 *  face, its leads running to a meter box with a screen. No moving parts. */
export function createMultimeterMachine(opts: { length: number; width: number }): {
  group: THREE.Group;
  dispose(): void;
} {
  const { length, width } = opts;
  const cz = (width - 1) / 2;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    group.add(m);
    pieces.push(m);
  };
  add(matBox(length + 2.2, 0.16, width + 2.2, steelThin), length / 2, 0.08, cz); // base
  // two insulating blocks
  for (const bx of [length * 0.28, length * 0.72]) {
    add(matBox(0.8, 0.7, width + 0.7, insulator), bx, 0.51, cz);
  }
  // probes at the two end faces
  for (const px of [-0.25, length + 0.5]) {
    const probe = matBox(0.22, 1.4, width + 0.5, darkPlate);
    add(probe, px + 0.11, 1.16, cz);
  }
  // meter box with a screen, beside the bar
  const meterX = length + 2.3;
  add(matBox(1.35, 1.35, 0.55, darkPlate), meterX, 1.15, cz); // housing
  const screen = boxScreen(1.05, 0.62);
  add(screen, meterX, 1.32, cz + 0.29);
  // leads from each probe down to the meter
  for (const px of [0.0, length + 0.5]) {
    const lead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, Math.abs(meterX - px) + 1.2, 8),
      new THREE.MeshStandardMaterial({ color: "#c42b1c" }),
    );
    lead.rotation.z = Math.PI / 2;
    add(lead, (px + meterX) / 2, 0.42, cz + (0.55 + (px < length / 2 ? 0 : 0)));
  }
  return {
    group,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

function boxScreen(w: number, h: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), new THREE.MeshStandardMaterial({ color: "#9fe8a0", emissive: "#3d7a3d", emissiveIntensity: 0.6 }));
}

// P5 rigs: testbed, drop tower, container.

const glass = new THREE.MeshStandardMaterial({ color: "#cfe4ee", transparent: true, opacity: 0.22, roughness: 0.1 });
const slabDark = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });
const buildingMat = new THREE.MeshStandardMaterial({ color: "#c9a25a", roughness: 0.8 });

/** Testbed: a clear-sided box around the bed. The walls are glass; the
 *  bottom is the steel tray the footing pushes. A model building (a tall
 *  box) stands on the footing and is placed by the view. */
export function createTestbedMachine(opts: { size: number }): {
  group: THREE.Group;
  building: THREE.Mesh;
  dispose(): void;
} {
  const { size } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z); group.add(m); pieces.push(m);
  };
  const cz = (size - 1) / 2;
  // tray under the bed
  add(box(size * 1.25, 0.14, size * 1.25, slabDark), size / 2, -0.07, cz);
  // four glass walls, one cell thick, open at the top
  const wallH = size * 0.9 + 1.5;
  const t = 0.08;
  add(box(size * 1.25, wallH, t, glass), size / 2, wallH / 2, -t / 2);
  add(box(size * 1.25, wallH, t, glass), size / 2, wallH / 2, size - 1 + t / 2);
  add(box(t, wallH, size * 1.25, glass), -t / 2, wallH / 2, cz);
  add(box(t, wallH, size * 1.25, glass), size - 1 + t / 2, wallH / 2, cz);
  const building = box(2.0, 4.5, 2.0, buildingMat);
  group.add(building); pieces.push(building);
  return {
    group, building,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Drop tower: two upright rails with a crossbar at the top, a plate on two
 *  supports, and a cylinder weight between the rails. The view positions the
 *  weight so its bottom follows the striker face. */
export function createDropMachine(opts: { length: number; depth: number; lift: number }): {
  group: THREE.Group;
  weight: THREE.Mesh;
  dispose(): void;
} {
  const { length, depth, lift } = opts;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cz = (depth - 1) / 2;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z); group.add(m); pieces.push(m);
  };
  add(box(length * 1.2, 0.16, depth * 2.0, slabDark), (length - 1) / 2, 0.08, cz); // base slab
  // two supports (the plate sits on these)
  for (const rx of [1, length - 2]) {
    add(box(0.9, lift, depth * 1.15, steel), rx, 0.16 + lift / 2, cz);
  }
  const top = lift + 4.2;
  for (const rx of [1, length - 2]) {
    add(box(0.28, top, 0.28, steel), rx, top / 2, cz);
  }
  add(box(length + 0.8, 0.3, depth + 0.8, steel), (length - 1) / 2, top, cz); // crossbar
  const weight = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.6, 20), dark);
  group.add(weight); pieces.push(weight);
  return {
    group, weight,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}

/** Container: a plain tray under the box. The walls and contents are drawn
 *  by the view. */
export function createContainerMachine(opts: { size: [number, number, number] }): {
  group: THREE.Group;
  dispose(): void;
} {
  const [nx, _ny, nz] = opts.size;
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z); group.add(m); pieces.push(m);
  };
  add(box(nx * 1.3, 0.16, nz * 1.3, slabDark), (nx - 1) / 2, -0.08, (nz - 1) / 2);
  return {
    group,
    dispose() { pieces.forEach((p) => p.geometry.dispose()); },
  };
}
