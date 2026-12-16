// Smart rig views (P6): one small rig per behaviour, built from three.js
// primitives with numbers in data/rigs.json. The lattice is only the
// specimen (the disc, the wire, the lens, the blade, the legs); the
// machine around it is drawn here.
import * as THREE from "three";
import rigs from "../../data/rigs.json";
import { SMART, type SmartExperiment } from "../sim/smart";
import { waterTintRgb, spikeLayout, hexToRgb } from "./maths";

const s = rigs.smart as any;

const dark = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });
const steel = new THREE.MeshStandardMaterial({ color: "#5c636b", roughness: 0.6, metalness: 0.4 });
const brass = new THREE.MeshStandardMaterial({ color: "#c9a24a", roughness: 0.5, metalness: 0.3 });

export interface SmartRigShape { maxX: number; maxY: number; maxZ: number }

export interface SmartRig {
  group: THREE.Group;
  /** Redraw after the specimen moved. maxTop is the tallest drawn node (lattice y). */
  update(maxTop: number): void;
  dispose(): void;
}

const box = (w: number, h: number, d: number, mat: THREE.Material) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);

function piece(group: THREE.Group, pieces: THREE.Mesh[], m: THREE.Mesh, x: number, y: number, z: number) {
  m.position.set(x, y, z);
  group.add(m);
  pieces.push(m);
}

function leadTo(from: THREE.Vector3, to: THREE.Vector3, radius: number, mat: THREE.Material, group: THREE.Group, pieces: THREE.Mesh[]) {
  const len = from.distanceTo(to);
  const lead = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
  lead.rotation.z = Math.PI / 2;
  lead.position.copy(from).lerp(to, 0.5);
  group.add(lead);
  pieces.push(lead as unknown as THREE.Mesh);
}

export function createSmartRig(exp: SmartExperiment, dims: SmartRigShape): SmartRig | null {
  const sm = exp.smart;
  const d = SMART[sm.behaviour];
  const isSmartMaterial = sm.material === d.materials[0];
  const choiceObj = (d as any).choices.find((c: any) => c.label === sm.choice);
  const group = new THREE.Group();
  const pieces: THREE.Mesh[] = [];
  const cx = (dims.maxX - 1) / 2;
  const cz = (dims.maxZ - 1) / 2;

  if (sm.behaviour === "piezo") return buildPiezo(group, pieces, dims, cx, cz);
  if (sm.behaviour === "shapeMemory") return buildShapeMemory(group, pieces, dims, cx, cz, sm);
  if (sm.behaviour === "photochromic") return buildPhotochromic(group, pieces, dims, cx, cz, sm, choiceObj);
  if (sm.behaviour === "mrFluid" || sm.behaviour === "erFluid")
    return buildFluid(group, pieces, dims, cx, cz, sm, choiceObj, isSmartMaterial);
  if (sm.behaviour === "thermoelectric") return buildThermoelectric(group, pieces, dims, cx, cz);
  return null;
}

// ---- piezo: a small press with a platen that follows the disc, two leads to a meter box ----
function buildPiezo(group: THREE.Group, pieces: THREE.Mesh[], dims: SmartRigShape, cx: number, cz: number): SmartRig {
  const d = s.piezo;
  const darkMat = new THREE.MeshStandardMaterial({ color: "#26282c", roughness: 0.8 });
  piece(group, pieces, box(d.baseW, d.baseH, d.baseD, dark), cx, -d.baseH / 2, cz);
  const colH = Math.max(dims.maxY * 2.2, dims.maxY + 4);
  for (const side of [-1, 1]) {
    piece(group, pieces, box(0.9, colH, 0.9, steel), cx + side * (d.baseW / 2 - 0.8), colH / 2, cz);
  }
  piece(group, pieces, box(d.baseW, 0.7, d.baseD, steel), cx, colH + 0.35, cz);
  const platen = box(d.platenW, d.platenH, d.platenD, darkMat);
  piece(group, pieces, platen, cx, dims.maxY + d.platenH / 2 + 0.15, cz);
  const meterX = cx + d.baseW / 2 + s.meter.side;
  const meterY = Math.max(dims.maxY / 2, 2);
  piece(group, pieces, box(s.meter.w, s.meter.h, s.meter.d, darkMat), meterX, meterY, cz);
  const face = box(s.meter.w * 0.7, s.meter.h * 0.55, 0.06, new THREE.MeshStandardMaterial({ color: "#e8f0d8", roughness: 0.4, emissive: "#c8ddb0", emissiveIntensity: 0.5 }));
  piece(group, pieces, face, meterX, meterY, cz - s.meter.d / 2 - 0.04);
  for (const zc of [cz - 1.6, cz + 1.6]) {
    leadTo(new THREE.Vector3(cx, meterY, zc), new THREE.Vector3(meterX, meterY, zc), s.lead.radius, brass, group, pieces);
  }
  return {
    group,
    update(maxTop: number) {
      platen.position.y = maxTop + s.piezo.platenH / 2 + 0.15;
    },
    dispose() {
      pieces.forEach((p) => p.geometry.dispose());
      darkMat.dispose();
    },
  };
}

// ---- shapeMemory: beaker of water under the wire, heater base below ----
function buildShapeMemory(group: THREE.Group, pieces: THREE.Mesh[], _dims: SmartRigShape, cx: number, _cz: number, sm: SmartExperiment["smart"]): SmartRig {
  const b = s.beaker;
  const h = s.heater;
  const heater = box(h.width, h.height, h.depth, new THREE.MeshStandardMaterial({ color: "#7a1e12", roughness: 0.6, emissive: "#3a0f08", emissiveIntensity: 0.7 }));
  piece(group, pieces, heater, cx, -h.height / 2, 0);
  const wallMat = new THREE.MeshStandardMaterial({ color: "#cfe4ee", transparent: true, opacity: 0.22, roughness: 0.15, side: THREE.DoubleSide });
  piece(group, pieces, box(b.width, b.height, b.depth, wallMat), cx, b.height / 2, 0);
  const waterMat = new THREE.MeshStandardMaterial({ color: s.waterColdColour as string, transparent: true, opacity: 0.68, roughness: 0.4 });
  const water = box(b.width - 2 * b.wall, b.height * b.waterLevel, b.depth - 2 * b.wall, waterMat);
  piece(group, pieces, water, cx, (b.height * b.waterLevel) / 2 + 0.3, 0);
  return {
    group,
    update() {
      const [r, g, bl] = waterTintRgb(s.waterColdColour as string, s.waterWarmColour as string, sm.bath ?? 20);
      waterMat.color.setRGB(r, g, bl, THREE.SRGBColorSpace);
    },
    dispose() {
      pieces.forEach((p) => p.geometry.dispose());
      waterMat.dispose(); wallMat.dispose();
    },
  };
}

// ---- photochromic: lamp head above the lens, glows violet under the UV lamp ----
function buildPhotochromic(
  group: THREE.Group, pieces: THREE.Mesh[], dims: SmartRigShape, cx: number, cz: number,
  sm: SmartExperiment["smart"], choiceObj: any,
): SmartRig {
  const lp = s.lamp;
  const headMat = new THREE.MeshStandardMaterial({ color: "#3a3a40", roughness: 0.6, emissive: "#f2f2ee", emissiveIntensity: 0.8 });
  const head = box(lp.headW, lp.headH, lp.headD, headMat);
  piece(group, pieces, head, cx, dims.maxY + lp.offset + lp.headH / 2, cz);
  const glowMat = new THREE.MeshStandardMaterial({ color: "#f2f2ee", emissive: "#f2f2ee", emissiveIntensity: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
  const glow = new THREE.Mesh(new THREE.ConeGeometry(lp.headW * 0.5, lp.headH * 1.3, 16, 1, true), glowMat);
  glow.position.set(cx, dims.maxY + lp.offset - lp.headH * 0.55, cz);
  group.add(glow); pieces.push(glow);
  const isUV = choiceObj != null && choiceObj.uv === 1;
  return {
    group,
    update() {
      if (!sm.lamp) {
        headMat.emissive.set("#000000"); headMat.emissiveIntensity = 0;
        glowMat.emissive.set("#000000"); glowMat.emissiveIntensity = 0;
        glowMat.color.set("#3a3a40");
        return;
      }
      const [r, g, bl] = hexToRgb((isUV ? s.lampVioletColour : s.lampWhiteColour) as string);
      headMat.emissive.setRGB(r, g, bl, THREE.SRGBColorSpace); headMat.emissiveIntensity = isUV ? 1.4 : 0.8;
      glowMat.color.setRGB(r, g, bl, THREE.SRGBColorSpace); glowMat.emissive.setRGB(r, g, bl, THREE.SRGBColorSpace);
      glowMat.emissiveIntensity = isUV ? 1.6 : 0.7;
    },
    dispose() {
      pieces.forEach((p) => p.geometry.dispose());
      headMat.dispose(); glowMat.dispose();
    },
  };
}

// ---- mrFluid / erFluid: cup of fluid, spikes while the field is on ----
function buildFluid(
  group: THREE.Group, pieces: THREE.Mesh[], _dims: SmartRigShape, cx: number, cz: number,
  sm: SmartExperiment["smart"], choiceObj: any, isSmartMaterial: boolean,
): SmartRig {
  const cp = s.cup;
  const plateMat = new THREE.MeshStandardMaterial({ color: "#2e3237", roughness: 0.7 });
  piece(group, pieces, box(cp.width + cp.wall, 0.5, cp.depth + cp.wall, plateMat), cx, -cp.height - 0.25, cz);
  const wallMat = new THREE.MeshStandardMaterial({ color: "#cfe4ee", transparent: true, opacity: 0.28, roughness: 0.12, side: THREE.DoubleSide });
  const wallH = cp.height + 2;
  const wallY = -cp.height + wallH / 2;
  piece(group, pieces, box(cp.wall, wallH, cp.depth + cp.wall, wallMat), cx - cp.width / 2 - cp.wall / 2, wallY, cz);
  piece(group, pieces, box(cp.wall, wallH, cp.depth + cp.wall, wallMat), cx + cp.width / 2 + cp.wall / 2, wallY, cz);
  piece(group, pieces, box(cp.width, wallH, cp.wall, wallMat), cx, wallY, cz - cp.depth / 2 - cp.wall / 2);
  piece(group, pieces, box(cp.width, wallH, cp.wall, wallMat), cx, wallY, cz + cp.depth / 2 + cp.wall / 2);
  const fluidColour = (SMART.fluids as any[]).find((f: any) => f.name === sm.material)?.colour ?? "#3a3a40";
  const fluidMat = new THREE.MeshStandardMaterial({ color: fluidColour, roughness: 0.45 });
  // A hair inside the walls, so the faces do not flicker against them.
  piece(group, pieces, box(cp.width - 0.1, cp.height, cp.depth - 0.1, fluidMat), cx, -cp.height / 2, cz);
  const fieldOn = choiceObj != null && choiceObj.yieldStress > 0;
  if (fieldOn && isSmartMaterial) {
    const sd = s.spikes;
    const layout = spikeLayout(17, 8, cp.width - 2, cp.depth - 1, sd.hMin, sd.hMax, sd.max);
    for (const sp of layout) {
      const spikeMat = new THREE.MeshStandardMaterial({ color: "#e8b25a", roughness: 0.5 });
      const spike = box(sd.w, sp.h, sd.w, spikeMat);
      spike.position.set(cx - cp.width / 2 + 1 + sp.x, sp.h / 2, cz - cp.depth / 2 + 0.5 + sp.z);
      group.add(spike); pieces.push(spike);
    }
  }
  if (sm.behaviour === "mrFluid") {
    for (let i = 0; i < s.coil.turns; i++) {
      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(s.coil.radius, s.coil.tube, 8, 32),
        new THREE.MeshStandardMaterial({ color: "#b5643a", roughness: 0.5, metalness: 0.5 }),
      );
      torus.rotation.x = Math.PI / 2;
      // Wrap the cup: the ring is cup-wide in x and squashed to the cup's depth.
      const rx = cp.width / 2 + cp.wall + s.coil.tube;
      torus.scale.set(rx / s.coil.radius, (cp.depth / 2 + cp.wall + s.coil.tube) / s.coil.radius, 1);
      torus.position.set(cx, -cp.height / 2 + (i - (s.coil.turns - 1) / 2) * 2.4, cz);
      group.add(torus); pieces.push(torus as unknown as THREE.Mesh);
    }
  } else {
    const leadMat = new THREE.MeshStandardMaterial({ color: "#8a4fd0", roughness: 0.5 });
    for (const side of [-1, 1]) {
      const px = cx + side * (cp.width / 2 + s.plates.w / 2 + 0.4);
      piece(group, pieces, box(s.plates.w, s.plates.h, s.plates.d, steel), px, -cp.height / 2, cz);
      const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3, 6), leadMat);
      lead.position.set(px, -cp.height / 2 + s.plates.h / 2 + 1.5, cz);
      group.add(lead); pieces.push(lead as unknown as THREE.Mesh);
    }
  }
  return {
    group,
    update() {},
    dispose() {
      pieces.forEach((p) => p.geometry.dispose());
      fluidMat.dispose(); wallMat.dispose();
    },
  };
}

// ---- thermoelectric: hot plate, ceramic plates, finned heat sink, leads, meter ----
function buildThermoelectric(group: THREE.Group, pieces: THREE.Mesh[], dims: SmartRigShape, cx: number, cz: number): SmartRig {
  const th = s.thermo;
  const plateMat = new THREE.MeshStandardMaterial({ color: "#3a3a40", roughness: 0.5, emissive: "#7a1e12", emissiveIntensity: 0.35 });
  piece(group, pieces, box(th.plate.w, th.plate.h, th.plate.d, plateMat), cx, -th.plate.h / 2 - 0.5, cz);
  const ceramicMat = new THREE.MeshStandardMaterial({ color: "#efe8dc", roughness: 0.7 });
  piece(group, pieces, box(th.ceramic.w, th.ceramic.h, th.ceramic.d, ceramicMat), cx, -0.25 - th.ceramic.h / 2 + 0.5, cz);
  const topCeramicY = dims.maxY + th.ceramic.h / 2;
  piece(group, pieces, box(th.ceramic.w, th.ceramic.h, th.ceramic.d, ceramicMat), cx, topCeramicY, cz);
  const finMat = new THREE.MeshStandardMaterial({ color: "#8a9199", roughness: 0.5, metalness: 0.4 });
  const finCount = th.fins.count;
  for (let i = 0; i < finCount; i++) {
    const fx = cx - th.ceramic.w / 2 + ((i + 0.5) * th.ceramic.w) / finCount;
    piece(group, pieces, box(th.fins.w, th.fins.h, th.fins.d, finMat), fx, topCeramicY + th.ceramic.h / 2 + th.fins.h / 2, cz);
  }
  const meterX = cx + dims.maxX / 2 + s.meter.side;
  const meterY = dims.maxY / 2;
  piece(group, pieces, box(s.meter.w, s.meter.h, s.meter.d, dark), meterX, meterY, cz);
  for (const zc of [cz - 1.2, cz + 1.2]) {
    leadTo(new THREE.Vector3(cx, meterY, zc), new THREE.Vector3(meterX, meterY, zc), s.lead.radius, brass, group, pieces);
  }
  return {
    group,
    update() {},
    dispose() {
      pieces.forEach((p) => p.geometry.dispose());
      plateMat.dispose(); ceramicMat.dispose(); finMat.dispose();
    },
  };
}
