// Mechanisms rig view: the machine drawn from three.js primitives around
// the crate, moved each frame from the rule's state (src/sim/mechanisms.ts).
// Units are rig units (one crate voxel); sizes in data/mechanisms.json.
import * as THREE from "three";
import data from "../../data/mechanisms.json";
import { camLift, RIG, type MechanismExperiment, type MechanismSetup } from "../sim/mechanisms";

const dark = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });
const steel = new THREE.MeshStandardMaterial({ color: "#8a929b", roughness: 0.5, metalness: 0.4 });
const brass = new THREE.MeshStandardMaterial({ color: "#c9a24a", roughness: 0.5, metalness: 0.3 });
const rope = new THREE.MeshStandardMaterial({ color: "#d9c79a", roughness: 0.9 });
const effortMat = new THREE.MeshStandardMaterial({ color: "#e0533d", roughness: 0.6 });

export interface MechanismRig {
  group: THREE.Group;
  update(): void;
  dispose(): void;
}

export function createMechanismRig(exp: MechanismExperiment): MechanismRig {
  const m = exp.mech, s = m.setup, u = data.unit;
  const group = new THREE.Group();
  const meshes: THREE.Mesh[] = [];
  const add = (mesh: THREE.Mesh, parent: THREE.Object3D = group) => { parent.add(mesh); meshes.push(mesh); return mesh; };
  const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D) => {
    const b = add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), parent);
    b.position.set(x, y, z);
    return b;
  };
  /** A disc facing z (a wheel, a gear, a drum). */
  const disc = (r: number, depth: number, mat: THREE.Material, parent?: THREE.Object3D) => {
    const c = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 32), mat), parent);
    c.rotation.x = Math.PI / 2;
    return c;
  };
  /** A rope from a to b, re-laid each frame. */
  const ropes: { mesh: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3 }[] = [];
  const line = (mat = rope) => {
    const mesh = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), mat));
    const r = { mesh, a: new THREE.Vector3(), b: new THREE.Vector3() };
    ropes.push(r);
    return r;
  };
  const lay = (r: (typeof ropes)[number]) => {
    const len = Math.max(1e-3, r.a.distanceTo(r.b));
    r.mesh.scale.set(1, len, 1);
    r.mesh.position.copy(r.a).lerp(r.b, 0.5);
    r.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), r.b.clone().sub(r.a).normalize());
  };
  const crateTop = () => m.crate[1] - 0.5 + data.crate;

  let update = () => {};
  if (s.type === "lever") update = buildLever(s);
  else if (s.type === "pulley") update = buildPulley(s);
  else if (s.type === "cam") update = buildCam(s);
  else update = buildWinch(s);

  function buildLever(s: MechanismSetup) {
    const side = s.class === 1 ? -1 : 1;
    const load = side * (s.loadArm! / u), effort = s.effortArm! / u;
    const lo = Math.min(0, load, effort) - 1, hi = Math.max(0, load, effort) + 1;
    box(1.2, RIG.pivotHeight - RIG.beam / 2, 1.6, dark, 0, (RIG.pivotHeight - RIG.beam / 2) / 2, 0); // fulcrum
    box(hi - lo + 2, 0.2, 4, dark, (hi + lo) / 2, -0.1, 0); // base
    const beam = new THREE.Group();
    beam.position.y = RIG.pivotHeight;
    group.add(beam);
    box(hi - lo, RIG.beam, 1.2, brass, (hi + lo) / 2, 0, 0, beam);
    // The effort: an arrow at the effort point, down for class 1 (pushing
    // the long end down), up for 2 and 3 (lifting).
    const dir = s.class === 1 ? -1 : 1;
    const arrow = add(new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 12), effortMat), beam);
    arrow.rotation.z = dir > 0 ? 0 : Math.PI;
    arrow.position.set(effort, dir > 0 ? -RIG.beam / 2 - 0.6 : RIG.beam / 2 + 0.6, 0);
    return () => { beam.rotation.z = side * m.angle; };
  }

  function buildPulley(s: MechanismSetup) {
    const n = s.ropes!, top = RIG.pulleyTop, r = 0.8;
    box(8, 0.2, 5, dark, 1, -0.1, 0); // base
    box(0.4, top + 1, 0.4, dark, -3, (top + 1) / 2, -2.5); // post
    box(0.4, 0.4, 2.9, dark, -3, top + 1, -1.05); // arm over the pulley
    box(3.4, 0.4, 0.4, dark, -1.3, top + 1, 0);
    // Top wheels hold every other rope; the moving block under them holds the rest.
    const topWheels = Math.ceil(n / 2), lowWheels = Math.floor(n / 2);
    const zOf = (i: number, count: number) => (i - (count - 1) / 2) * 0.5;
    for (let i = 0; i < topWheels; i++) disc(r, 0.3, steel).position.set(0, top, zOf(i, topWheels));
    const block = new THREE.Group();
    group.add(block);
    for (let i = 0; i < lowWheels; i++) disc(r, 0.3, steel, block).position.set(0, 0, zOf(i, lowWheels));
    box(0.3, 1, 0.3, dark, 0, -0.9, 0, block); // hook
    block.visible = lowWheels > 0;
    const falls = Array.from({ length: n }, () => line());
    const pull = line(effortMat);
    const hand = box(0.5, 0.5, 0.5, effortMat);
    return () => {
      const blockY = crateTop() + 1.4;
      block.position.set(0, blockY, 0);
      falls.forEach((f, i) => {
        const x = i % 2 ? r : -r, z = zOf(i, n) * 0.6;
        f.a.set(x, top, z);
        f.b.set(x, n === 1 ? crateTop() : blockY, z);
        lay(f);
      });
      // The free end, pulled hand over hand: the hand slides down and starts again.
      const reach = top - 4;
      const y = top - 2 - ((m.effortMoved / u) % reach);
      pull.a.set(r + 0.4, top, 0);
      pull.b.set(r + 0.4, y, 0);
      lay(pull);
      hand.position.set(r + 0.4, y, 0);
    };
  }

  function buildWinch(s: MechanismSetup) {
    const drumR = s.drum! / u, shaftY = RIG.shaft, gz = -3;
    box(18, 0.2, 7, dark, 0, -0.1, -1.5); // base
    for (const z of [-2.2, 1.6]) box(0.4, shaftY, 0.4, dark, 0, shaftY / 2, z); // drum stands
    const drumGroup = new THREE.Group();
    drumGroup.position.set(0, shaftY, 0);
    group.add(drumGroup);
    disc(drumR, 3, brass, drumGroup);
    box(0.25, drumR * 1.8, 3.05, dark, 0, 0, 0, drumGroup); // a stripe, so the drum is seen to turn
    // The jib: a post and a pulley the rope runs over before it drops to the crate.
    const jibR = drumR;
    box(0.4, RIG.jibHeight, 0.4, dark, RIG.jib, RIG.jibHeight / 2, -0.8);
    const jibWheel = new THREE.Group();
    jibWheel.position.set(RIG.jib, RIG.jibHeight, 0);
    group.add(jibWheel);
    disc(jibR, 0.4, steel, jibWheel);
    box(0.15, jibR * 1.8, 0.45, dark, 0, 0, 0, jibWheel);
    const across = line();
    const hang = line();

    // Wheels from the crank shaft (x left) to the drum shaft (x 0), at depth
    // gz. rate: how fast each turns for one turn of the crank, signed.
    const wheels: { group: THREE.Group; rate: number }[] = [];
    const wheel = (radius: number, x: number, z: number, rate: number, teeth: number, mat: THREE.Material) => {
      const g = new THREE.Group();
      g.position.set(x, shaftY, z);
      group.add(g);
      disc(radius, 0.5, mat, g);
      if (teeth) for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        box(0.18, 0.3, 0.5, mat, Math.cos(a) * (radius + 0.1), Math.sin(a) * (radius + 0.1), 0, g).rotation.z = a;
      } else box(0.2, radius * 1.9, 0.55, dark, 0, 0, 0, g); // a spoke, so a pulley is seen to turn
      wheels.push({ group: g, rate });
    };
    let crankX: number;
    if (s.type === "belt") {
      const [r1, r2] = s.pulleys!.map((d) => d / 2 / u) as [number, number];
      crankX = -(r1 + r2 + 2.5);
      wheel(r1, crankX, gz, 1, 0, steel);
      wheel(r2, 0, gz, r1 / r2, 0, steel);
      for (const sgn of [1, -1]) {
        const b = line(dark);
        b.a.set(crankX, shaftY + sgn * r1, gz);
        b.b.set(0, shaftY + sgn * r2, gz);
        lay(b);
        ropes.pop(); // the belt is laid once
      }
    } else {
      const mod = RIG.module, gap = 0.15, pairs = s.teeth!;
      const idler = s.idler ?? 0;
      let width = 0;
      pairs.forEach(([a, b], i) => { width += (a + b) * mod + gap + (i === 0 && idler ? 2 * idler * mod : 0); });
      crankX = -width;
      let x = crankX, rate = 1;
      pairs.forEach(([a, b], i) => {
        const z = gz - i * 0.6; // compound: the next pair sits behind, on the shared shaft
        const mat = i % 2 ? brass : steel;
        wheel(a * mod, x, z, rate, a, mat);
        let next = x + (a + b) * mod + gap;
        // An idler between the first pair: turns the other way, then flips back.
        if (i === 0 && idler) {
          wheel(idler * mod, x + (a + idler) * mod + gap / 2, z, -rate * (a / idler), idler, dark);
          next += 2 * idler * mod;
          rate = rate * (a / b);
        } else rate = -rate * (a / b);
        wheel(b * mod, next, z, rate, b, mat);
        x = next;
      });
    }
    // The crank handle on the first shaft.
    const crank = new THREE.Group();
    crank.position.set(crankX, shaftY, gz + 0.6);
    group.add(crank);
    const arm = s.crank! / u;
    box(arm, 0.35, 0.25, dark, arm / 2, 0, 0, crank);
    const knob = add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 12), effortMat), crank);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(arm, 0, 0.6);
    box(0.4, shaftY, 0.4, dark, crankX, shaftY / 2, gz - 1.5); // crank stand
    return () => {
      crank.rotation.z = m.angle;
      for (const w of wheels) w.group.rotation.z = m.angle * w.rate;
      drumGroup.rotation.z = m.drumAngle;
      across.a.set(0, shaftY + drumR, 0);
      across.b.set(RIG.jib, RIG.jibHeight + jibR, 0);
      lay(across);
      jibWheel.rotation.z = -m.loadRaised / u / jibR;
      hang.a.set(RIG.jib + jibR, RIG.jibHeight, 0);
      hang.b.set(RIG.jib + jibR, crateTop(), 0);
      lay(hang);
    };
  }

  function buildCam(s: MechanismSetup) {
    const base = RIG.camBase, L = s.lift / u, shaftY = RIG.shaft;
    box(6, 0.2, 5, dark, 0, -0.1, 0); // base
    box(0.5, shaftY, 0.5, dark, 0, shaftY / 2, -1.5); // shaft stand
    // The profile: the radius pointing up is the follower's rise, so the
    // shape's radius at angle psi is the rise a quarter turn earlier.
    const shape = new THREE.Shape();
    const N = 160;
    for (let i = 0; i <= N; i++) {
      const psi = (i / N) * Math.PI * 2;
      const r = base + L * camLift(s.profile!, psi - Math.PI / 2);
      if (i === 0) shape.moveTo(r * Math.cos(psi), r * Math.sin(psi));
      else shape.lineTo(r * Math.cos(psi), r * Math.sin(psi));
    }
    const camGroup = new THREE.Group();
    camGroup.position.set(0, shaftY, 0);
    group.add(camGroup);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    geo.translate(0, 0, -0.5);
    add(new THREE.Mesh(geo, brass), camGroup);
    disc(0.3, 1.4, dark, camGroup);
    // Follower guide and rod.
    const guideH = shaftY + base + L + RIG.rod;
    for (const sx of [-1, 1]) box(0.3, guideH, 0.3, dark, sx * 1.1, guideH / 2, -1.2);
    box(2.5, 0.3, 0.3, dark, 0, guideH - 0.5, -1.2);
    const rod = box(0.5, RIG.rod, 0.5, steel);
    return () => {
      camGroup.rotation.z = -m.angle;
      rod.position.set(0, shaftY + base + L * camLift(s.profile!, m.angle) + RIG.rod / 2, 0);
    };
  }

  update();
  return {
    group,
    update,
    dispose() { meshes.forEach((x) => x.geometry.dispose()); },
  };
}
