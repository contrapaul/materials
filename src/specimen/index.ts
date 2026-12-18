// Rig view: the specimen drawn as a scale model on the bench, inside a
// machine from three.js primitives. Units of the group are lattice units;
// group.scale turns them into metres (the "scale model" look).
import { STATE_STRIDE, SLOTS } from "../sim/lattice";
import * as THREE from "three";
import type { RigView } from "../core/types";
import type { Experiment } from "../sim/experiments";
import { materialById } from "../sim/materials";
import rigs from "../../data/rigs.json";
import { blendColourRgb, glowAmount, hexToRgb, instanceScale, isBroken, temperatureColourRgb, thermalColourRgb, puddlePosition, fitTurn } from "./maths";
import {
  createPressMachine, createImpactMachine, createHardnessMachine, createScaleMachine,
  createFurnaceMachine, createExpansionMachine, createHotplateMachine, createMultimeterMachine,
  createTestbedMachine, createDropMachine, createContainerMachine,
} from "./machines";
import { eatenFraction, streamSpawnCount, capStream, tintContents, lensTintRgb } from "./maths";
import { createVoxels } from "../render/voxels";
import { prng } from "../sim/container";
import { createSmartRig, type SmartRig } from "./smart";
import type { SmartExperiment } from "../sim/smart";
import type { ContainerExperiment } from "../sim/experiments";
import tuning from "../../data/tuning.json";
import renderJson from "../../data/render.json";
import { Dust } from "./dust";
import { createTensileRig } from "./tensile";
import { SCRATCH, type ScratchExperiment } from "../sim/scratch";
import { createLauncherRig, type LauncherRig } from "./launcher";
import { createMechanismRig, type MechanismRig } from "./mechanisms";
import { createBridgeRig, type BridgeRig } from "./bridge";
import type { BridgeExperiment } from "../sim/bridge";
import { HELMET_MAX_SIZE } from "../sim/helmet";
import { createHelmetRig, type HelmetRig } from "./helmet";
import type { HelmetExperiment } from "../sim/helmet";
import { FURNITURE, type FurnitureExperiment } from "../sim/furniture";
import { createFurnitureRig, type FurnitureRig } from "./furniture";
import { createVehicleRig, type VehicleRig } from "./vehicle";
import type { VehicleExperiment } from "../sim/vehicle";
import { SHEET_IDS } from "../sim/materials";
import type { MechanismExperiment } from "../sim/mechanisms";
import type { ProjectileExperiment } from "../sim/experiments";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _col = new THREE.Color();
const _hotRgb = hexToRgb(rigs.hotColour);
const GLOW = renderJson.glow;
// The 18 rest bond vectors, flattened (3 floats per slot, lattice SLOTS order),
// used by fitTurn to recover each cube's rotation. Built once.
const REST54 = new Float32Array(54);
for (let s = 0; s < 18; s++) { REST54[s * 3] = SLOTS[s]![0]; REST54[s * 3 + 1] = SLOTS[s]![1]; REST54[s * 3 + 2] = SLOTS[s]![2]; }
// Whether every drawn frame recomputes the turns. Measured on the 32,768-voxel
// press (Node, V8): the turn pass cost 0.4 ms before (count + axis spacing) and
// 7.7 ms after (fitTurn to convergence). Over the 2 ms budget, so per the card
// the turns are recomputed every other frame; the fit changes little between
// adjacent frames. Typical benches (a few hundred voxels) are far cheaper.
const TURNS_EVERY_FRAME = false;
// Base colour of each material id, precomputed once.
const baseRgb = new Map<number, [number, number, number]>();

/** A stool is drawn to the same scale as a chair. */
const CHAIR_HEIGHT = FURNITURE.size.seat + FURNITURE.size.board + FURNITURE.size.back;

export function createRigView(exp: Experiment): RigView {
  const L = exp.lattice;
  // Display scale: the model's tallest dimension is drawn at the
  // rigs.json displayHeight (tensile ~25 cm tall, press ~12 cm).
  let maxDim = 1;
  for (let i = 0; i < L.n; i++) {
    const x = L.cell[i * 3], y = L.cell[i * 3 + 1], z = L.cell[i * 3 + 2];
    maxDim = Math.max(maxDim, x + 1, y + 1, z + 1);
  }
  const displayHeight = rigs.displayHeight[exp.kind];
  // The scale keeps one size per voxel (its largest cube is 8 voxels), so a
  // bigger block looks bigger on the pan.
  // The helmet too: the head stays the same size whatever the liner.
  // Smart rigs keep one size per voxel down to smartMinVoxels, so a small
  // specimen (the thermoelectric module) is not blown up to fill the view.
  const scale = displayHeight / (exp.kind === "scale" ? 8 : exp.kind === "smart" ? Math.max(maxDim, rigs.smartMinVoxels) : exp.kind === "helmet" ? HELMET_MAX_SIZE : exp.kind === "furniture" ? CHAIR_HEIGHT : maxDim);

  const group = new THREE.Group();
  group.scale.setScalar(scale);

  const voxels = createVoxels(L.n);
  const mesh = voxels.mesh;
  for (let i = 0; i < L.n; i++) voxels.setFinish(i, materialById(L.nodeU[i * 4]!).finish);
  group.add(mesh);

  let puddleCentre: [number, number] | null = null;
  let endX = -1, startX = -1;
  let maxX = 0, maxY = 0, maxZ = 0;
  let sumX = 0, sumZ = 0, minCellX = Infinity, maxCellX = -Infinity;
  for (let i = 0; i < L.n; i++) {
    maxX = Math.max(maxX, L.cell[i * 3] + 1);
    maxY = Math.max(maxY, L.cell[i * 3 + 1] + 1);
    maxZ = Math.max(maxZ, L.cell[i * 3 + 2] + 1);
    sumX += L.cell[i * 3]; sumZ += L.cell[i * 3 + 2];
    const cx = L.cell[i * 3]!;
    if (cx < minCellX) minCellX = cx;
    if (cx > maxCellX) maxCellX = cx;
  }
  puddleCentre = [sumX / L.n, sumZ / L.n];
  endX = maxCellX; startX = minCellX;
  const height = maxDim * 1.15;

  let tension: ReturnType<typeof createTensileRig> | null = null;
  let press: ReturnType<typeof createPressMachine> | null = null;
  let impact: ReturnType<typeof createImpactMachine> | null = null;
  let hardness: ReturnType<typeof createHardnessMachine> | null = null;
  let scaleRig: ReturnType<typeof createScaleMachine> | null = null;
  let furnaceRig: ReturnType<typeof createFurnaceMachine> | null = null;
  let expansionRig: ReturnType<typeof createExpansionMachine> | null = null;
  let hotplateRig: ReturnType<typeof createHotplateMachine> | null = null;
  let multimeterRig: ReturnType<typeof createMultimeterMachine> | null = null;
  let testbedRig: ReturnType<typeof createTestbedMachine> | null = null;
  let dropRig: ReturnType<typeof createDropMachine> | null = null;
  let launcherRig: LauncherRig | null = null;
  let containerRig: ReturnType<typeof createContainerMachine> | null = null;
  // The impact bar sits this many voxels up on its anvils, room for the
  // striker to push it down (the rig stops after 2 bar heights of travel).
  let lift = 0;

  const isSmart = exp.kind === "smart";
  const sm: SmartExperiment["smart"] | null = isSmart ? (exp as SmartExperiment).smart : null;
  let smartRig: SmartRig | null = null;
  let mechRig: MechanismRig | null = null;
  let bridgeRig: BridgeRig | null = null;
  let helmetRig: HelmetRig | null = null;
  let vehicleRig: VehicleRig | null = null;
  let furnitureRig: FurnitureRig | null = null;
  // Sheet materials are made up afresh for each car, colour and all.
  for (const id of SHEET_IDS) baseRgb.delete(id);

  if (exp.kind === "tensile" || exp.kind === "layup") {
    // Held rows run up from y = 0, so the grip is the highest held row + 1.
    let grip = 1;
    for (let i = 0; i < L.n; i++) if (L.nodeU[i * 4 + 1] === 1) grip = Math.max(grip, L.cell[i * 3 + 1] + 1);
    tension = createTensileRig({ length: Math.max(1, maxY - 2 * grip), width: maxX, depth: maxZ, grip, maxStrain: exp.maxStrain });
    mesh.position.y = tension.specimenLift; // the lower crosshead sits under the held rows
  } else if (exp.kind === "press") {
    press = createPressMachine({ size: maxX, height: maxY });
    mesh.position.y = press.specimenLift;
  } else if (exp.kind === "impact" || exp.kind === "bend") {
    // The bending bench is the same three-point layout as the impact rig.
    // support line x positions: distinct x of group 1 nodes
    const supp = new Set<number>();
    for (let i = 0; i < L.n; i++) if (L.nodeU[i * 4 + 1] === 1) supp.add(L.cell[i * 3]);
    const supportXs = [...supp].sort((a, b) => a - b);
    // striker mid-span column: impact strikes the two middle columns, the
    // bending bench its one middle column
    const c0 = exp.kind === "bend" ? (maxX - 1) / 2 - 0.5 : Math.floor(maxX / 2) - 1;
    lift = 2 * maxY + 1.5;
    impact = createImpactMachine({
      length: maxX, depth: maxZ, height: maxY, supportXs, strikerX: c0 + 0.5, lift,
    });
    mesh.position.y = lift;
  } else if (exp.kind === "hardness") {
    hardness = createHardnessMachine({ size: maxX, height: maxY });
  } else if (exp.kind === "furnace") {
    furnaceRig = createFurnaceMachine({ size: maxX });
  } else if (exp.kind === "expansion") {
    expansionRig = createExpansionMachine({ length: maxX - 1, width: maxY });
  } else if (exp.kind === "hotplate") {
    hotplateRig = createHotplateMachine({ width: maxX, height: maxY });
  } else if (exp.kind === "multimeter") {
    multimeterRig = createMultimeterMachine({ length: maxX - 1, width: maxY });
  } else if (exp.kind === "testbed") {
    // Building stands on the footing; details at the footing, not the bed.
    testbedRig = createTestbedMachine({ size: maxX });
  } else if (exp.kind === "drop") {
    lift = 2 * maxY + 1.0;
    dropRig = createDropMachine({ length: maxX, depth: maxZ, lift });
    mesh.position.y = lift;
  } else if (exp.kind === "projectile") {
    launcherRig = createLauncherRig({ size: maxX, thickness: maxY });
    lift = launcherRig.lift;
    mesh.position.y = lift;
  } else if (exp.kind === "container") {
    containerRig = createContainerMachine({ size: [maxX + 1, maxY, maxZ + 1] });
  } else if (exp.kind === "smart") {
    smartRig = createSmartRig(exp as SmartExperiment, { maxX, maxY, maxZ });
  } else if (exp.kind === "mechanism") {
    mechRig = createMechanismRig(exp as MechanismExperiment);
  } else if (exp.kind === "bridge") {
    bridgeRig = createBridgeRig(exp as BridgeExperiment);
  } else if (exp.kind === "helmet") {
    helmetRig = createHelmetRig(exp as HelmetExperiment, maxX);
  } else if (exp.kind === "furniture") {
    furnitureRig = createFurnitureRig(exp as FurnitureExperiment);
  } else if (exp.kind === "vehicle") {
    vehicleRig = createVehicleRig(exp as VehicleExperiment);
    // The cabin a shade darker than the nose, to tell the two sheets apart.
    const k = rigs.vehicleCabinShade, [r, g, b] = hexToRgb(materialById(SHEET_IDS[1]).color);
    baseRgb.set(SHEET_IDS[1], [r * k, g * k, b * k]);
  } else {
    scaleRig = createScaleMachine({ size: maxX });
  }
  // The specimen's base sits on the machine's hearth/rollers/plate.
  if (furnaceRig) mesh.position.y = furnaceRig.hearthTop;
  else if (expansionRig) mesh.position.y = 0.76;
  else if (hotplateRig) mesh.position.y = 0.62;
  else if (multimeterRig) mesh.position.y = 0.86;

  if (helmetRig) {
    mesh.position.y = helmetRig.lift();
    group.add(helmetRig.group);
  } else if (furnitureRig) {
    mesh.position.y = furnitureRig.lift;
    group.add(furnitureRig.group);
  } else if (vehicleRig) {
    vehicleRig.place(mesh);
    group.add(vehicleRig.group);
  } else if (bridgeRig) {
    // The bridge spans the gap at the top of its banks.
    mesh.position.y = bridgeRig.lift;
    group.add(bridgeRig.group);
  } else if (mechRig) {
    // The base slab sits a little under y 0: lift the rig and the crate together.
    const below = Math.max(0, -new THREE.Box3().setFromObject(mechRig.group).min.y);
    mechRig.group.position.y = below;
    mesh.position.y = below;
    group.add(mechRig.group);
  } else if (smartRig) {
    // Anything a smart rig draws below the specimen's base (the fluid cup,
    // the hot plate, the press base) would sink into the bench: lift the
    // rig and the specimen together so the lowest part sits on the top.
    const below = Math.max(0, -new THREE.Box3().setFromObject(smartRig.group).min.y);
    smartRig.group.position.y = below;
    mesh.position.y = below;
    group.add(smartRig.group);
  } else {
    const machineGroup = tension ? tension.group : press ? press.group : impact ? impact.group : hardness ? hardness.group : scaleRig ? scaleRig.group : furnaceRig ? furnaceRig.group : expansionRig ? expansionRig.group : hotplateRig ? hotplateRig.group : multimeterRig ? multimeterRig.group : testbedRig ? testbedRig.group : dropRig ? dropRig.group : launcherRig ? launcherRig.group : containerRig ? containerRig.group : scaleRig!.group;
    group.add(machineGroup);
  }

  // +x, +y, +z slot indices in lattice.ts
  const plusX = 0, plusY = 2, plusZ = 4;

  function nodePos(i: number, out: [number, number, number], exag: number) {
    const b = i * STATE_STRIDE, c = i * 3;
    const sx = L.state[b] - L.cell[c], sy = L.state[b + 1] - L.cell[c + 1], sz = L.state[b + 2] - L.cell[c + 2];
    out[0] = L.cell[c] + sx * exag;
    out[1] = L.cell[c + 1] + sy * exag;
    out[2] = L.cell[c + 2] + sz * exag;
  }

  const pos = new Float32Array(L.n * 3);
  const hidden = new Uint8Array(L.n);
  let showStress = false;
  let cut = false;
  const cutZ = helmetRig?.cutZ ?? vehicleRig?.cutZ ?? Infinity;
  const tmpPos: [number, number, number] = [0, 0, 0];
  const sp: [number, number, number] = [1, 1, 1];
  // Per-node turn (unit quaternion), kept across frames so a node with too
  // few live bonds to fit holds its last turn. Scratch buffers reused per node.
  const turns = new Float32Array(L.n * 4);
  for (let i = 0; i < L.n; i++) turns[i * 4 + 3] = 1;
  const now = new Float32Array(54);
  const prevT: [number, number, number, number] = [0, 0, 0, 1];
  const turnOut: [number, number, number, number] = [0, 0, 0, 1];
  let turnFrame = 0;

  const heatKinds = ["furnace", "expansion", "hotplate", "multimeter"];
  const isHeat = heatKinds.includes(exp.kind);
  const thermalCamera = exp.kind === "hotplate";

  // Container: contents box and stream of cubes.
  const isContainer = exp.kind === "container";
  const container = isContainer ? (exp as ContainerExperiment).container : null;
  let contentsMesh: THREE.Mesh | null = null;
  let contentsMat: THREE.MeshStandardMaterial | null = null;
  let streamMesh: THREE.InstancedMesh | null = null;
  let streamMat: THREE.MeshStandardMaterial | null = null;
  const STREAM_MAX = 300;
  let streamCubes: { x: number; y: number; z: number; vy: number; landed: boolean }[] = [];
  const streamRand = prng(7);
  let streamLast = Date.now();
  let startingMass = 0;
  if (container) {
    contentsMat = new THREE.MeshStandardMaterial({
      transparent: true, opacity: 0.6, roughness: 0.3,
      color: container.contents.colour,
    });
    contentsMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), contentsMat);
    group.add(contentsMesh);
    streamMat = new THREE.MeshStandardMaterial({ roughness: 0.4 });
    streamMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), streamMat, STREAM_MAX);
    streamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    streamMesh.frustumCulled = false;
    streamMesh.count = 0;
    group.add(streamMesh);
    // Starting mass: what is present now plus what has been eaten.
    for (let i = 0; i < L.n; i++) {
      if (L.state[i * STATE_STRIDE + 10] === 1) continue;
      const mid = L.nodeU[i * 4];
      if (!mid) continue;
      startingMass += materialById(mid).density * (container.h * container.h * container.h);
    }
    startingMass += container.lost;
  }

  // Hardness bench: voxels the scratch stylus cuts or the indenter knocks
  // loose (no bonds left) turn to dust grains that fall and heap up.
  const scratch = "scratch" in exp ? (exp as ScratchExperiment).scratch : null;
  const dust = hardness ? new Dust(rigs.dust) : null;
  const dusted = new Uint8Array(dust ? L.n : 0);
  const colTop = new Float32Array(dust ? maxX * maxZ : 0);
  let dustMesh: THREE.InstancedMesh | null = null;
  let dustMat: THREE.MeshStandardMaterial | null = null;
  let dustLast = performance.now();
  if (dust) {
    dustMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const g = rigs.dust.size;
    dustMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(g, g, g), dustMat, rigs.dust.max);
    dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    dustMesh.frustumCulled = false;
    dustMesh.count = 0;
    group.add(dustMesh);
  }
  const plateTop = hardness?.plateTop ?? 0;
  const ground = (x: number, z: number) => {
    const cx = Math.round(x), cz = Math.round(z);
    if (cx < 0 || cz < 0 || cx >= maxX || cz >= maxZ) return plateTop;
    return colTop[cx + maxX * cz]!;
  };

  function update(exaggeration: number) {
    if (dust) colTop.fill(plateTop);
    // Heat rigs: hottest node drives the glow / thermal range.
    let maxTemp = -Infinity;
    if (isHeat || (isSmart && sm?.behaviour === "thermoelectric")) {
      for (let i = 0; i < L.n; i++) {
        const t = L.state[i * STATE_STRIDE + 9]!;
        if (t > maxTemp) maxTemp = t;
      }
    }
    // Hot plate (P11): the bar sinks into its puddle as its bottom layers
    // melt, so the unmelted part is drawn this many layers lower.
    let sink = 0;
    if (exp.kind === "hotplate") {
      sink = Infinity;
      for (let i = 0; i < L.n; i++) {
        const m = materialById(L.nodeU[i * 4]!).melt;
        if (m === null || L.state[i * STATE_STRIDE + 9]! < m) sink = Math.min(sink, L.cell[i * 3 + 1]!);
      }
      if (sink === Infinity) sink = 0;
    }
    // Colours that stand for stress or temperature are drawn plain.
    voxels.setPlain(showStress || thermalCamera || sm?.behaviour === "thermoelectric");
    let lastR = -1, lastG = -1, lastB = -1;
    for (let i = 0; i < L.n; i++) {
      nodePos(i, tmpPos, exaggeration);
      tmpPos[1] -= sink;
      const b = i * STATE_STRIDE;
      const temp = L.state[b + 9]!;
      const mid = L.nodeU[i * 4]!;
      const mat = materialById(mid);
      const melted = mat.melt !== null && temp >= mat.melt;
      if (isHeat && melted && puddleCentre) {
        // Melted node: drops to the hearth and spreads outward from centre.
        const [px, , pz] = puddlePosition(tmpPos[0], tmpPos[1], tmpPos[2], puddleCentre[0], puddleCentre[1], rigs.puddleSpread);
        pos[i * 3] = px; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = pz;
      } else {
        pos[i * 3] = tmpPos[0]; pos[i * 3 + 1] = tmpPos[1]; pos[i * 3 + 2] = tmpPos[2];
      }
    }
    let meanTopY = 0, topCount = 0, meanBottomY = 0, bottomCount = 0;
    let maxTop = 0;
    // Cost cap: recompute the best-fit turns every frame, or every other frame
    // if the pass is too heavy (TURNS_EVERY_FRAME, set from the press measure).
    turnFrame = (turnFrame + 1) | 0;
    const computeTurns = TURNS_EVERY_FRAME || (turnFrame & 1) === 0;
    for (let i = 0; i < L.n; i++) {
      const b = i * STATE_STRIDE;
      const pi0 = pos[i * 3], pi1 = pos[i * 3 + 1], pi2 = pos[i * 3 + 2];
      // One pass over the bonds: collect each live bond's current vector (for
      // the best-fit turn) and count the live bonds.
      let live = 0;
      for (let s = 0; s < 18; s++) {
        const j = L.nbr[i * 18 + s];
        const o = s * 3;
        if (j < 0) { now[o] = 0; now[o + 1] = 0; now[o + 2] = 0; continue; }
        live++;
        now[o] = pos[j * 3] - pi0; now[o + 1] = pos[j * 3 + 1] - pi1; now[o + 2] = pos[j * 3 + 2] - pi2;
      }
      const broken = isBroken(L.nodeU[i * 4 + 2], live);
      // Best-fit turn of this cube's bonds; fitTurn keeps prev when too few are live.
      const tb = i * 4;
      if (computeTurns) {
        prevT[0] = turns[tb]; prevT[1] = turns[tb + 1]; prevT[2] = turns[tb + 2]; prevT[3] = turns[tb + 3];
        fitTurn(now, REST54, prevT, turnOut);
        turns[tb] = turnOut[0]; turns[tb + 1] = turnOut[1]; turns[tb + 2] = turnOut[2]; turns[tb + 3] = turnOut[3];
      } else {
        turnOut[0] = turns[tb]; turnOut[1] = turns[tb + 1]; turnOut[2] = turns[tb + 2]; turnOut[3] = turns[tb + 3];
      }
      const qx = turnOut[0], qy = turnOut[1], qz = turnOut[2], qw = turnOut[3];
      // The cube's three local axes (the rotation's columns). Stretch is measured
      // along these turned axes, not the room's.
      const ax0 = 1 - 2 * (qy * qy + qz * qz), ax1 = 2 * (qx * qy + qz * qw), ax2 = 2 * (qx * qz - qy * qw);
      const ay0 = 2 * (qx * qy - qz * qw), ay1 = 1 - 2 * (qx * qx + qz * qz), ay2 = 2 * (qy * qz + qx * qw);
      const az0 = 2 * (qx * qz + qy * qw), az1 = 2 * (qy * qz - qx * qw), az2 = 1 - 2 * (qx * qx + qy * qy);
      // Stretch along each turned axis, from that face neighbour's bond vector.
      let s0 = 1, s1 = 1, s2 = 1;
      if (L.nbr[i * 18 + plusX] >= 0) { const o = plusX * 3; s0 = Math.abs(now[o] * ax0 + now[o + 1] * ax1 + now[o + 2] * ax2); }
      if (L.nbr[i * 18 + plusY] >= 0) { const o = plusY * 3; s1 = Math.abs(now[o] * ay0 + now[o + 1] * ay1 + now[o + 2] * ay2); }
      if (L.nbr[i * 18 + plusZ] >= 0) { const o = plusZ * 3; s2 = Math.abs(now[o] * az0 + now[o + 1] * az1 + now[o + 2] * az2); }
      sp[0] = s0; sp[1] = s1; sp[2] = s2;
      const [sx, sy, sz] = instanceScale(sp, broken, rigs.brokenScale);
      const mat2 = materialById(L.nodeU[i * 4]!);
      const _melted = isHeat && puddleCentre && mat2.melt !== null && L.state[b + 9]! >= mat2.melt;
      _p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      let gone = (container !== null && L.state[b + 10] === 1) || hidden[i] === 1
        || (cut && L.cell[i * 3 + 2]! > cutZ);
      if (dust) {
        // Cut away, or knocked fully loose (a held node stays: it is the rig).
        // Damage is 1 when every bond has broken; both solvers write it,
        // while the bond list is only current on the CPU.
        const crumbled = L.state[b + 10] === 1 || (L.state[b + 3]! >= 0.999 && L.nodeU[i * 4 + 2]! > 0 && L.nodeU[i * 4 + 1] === 0);
        if (crumbled && !dusted[i]) {
          dusted[i] = 1;
          const base = hexToRgb(materialById(L.nodeU[i * 4]!).color);
          const k = 1 - rigs.dust.darken;
          dust.spawn(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!, [base[0] * k, base[1] * k, base[2] * k]);
        }
        gone = crumbled || hidden[i] === 1;
        if (!crumbled) {
          const c = L.cell[i * 3]! + maxX * L.cell[i * 3 + 2]!;
          colTop[c] = Math.max(colTop[c]!, pos[i * 3 + 1]! + 0.5);
        }
      }
      if (gone) _s.set(0, 0, 0);
      else if (_melted) _s.set(sx, 0.4, sz); else _s.set(sx, sy, sz);
      _q.set(qx, qy, qz, qw);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);

      const mid = L.nodeU[i * 4];
      let rgb = baseRgb.get(mid);
      if (!rgb) { rgb = hexToRgb(materialById(mid).color); baseRgb.set(mid, rgb); }
      const held = L.nodeU[i * 4 + 1] > 0;
      let cr: number, cg: number, cb: number;
      if (isHeat) {
        const temp = L.state[b + 9]!;
        if (thermalCamera) {
          const [r, g, bl] = thermalColourRgb(temp, tuning.roomTemp, Math.max(tuning.roomTemp + 1, maxTemp), rigs.thermalColdColour, rigs.thermalHotColour);
          cr = r; cg = g; cb = bl;
        } else {
          const [r, g, bl] = temperatureColourRgb(rgb, temp, rigs.heatStops);
          cr = r; cg = g; cb = bl;
        }
        voxels.setGlow(i, thermalCamera ? 0 : glowAmount(temp, GLOW.start, GLOW.full, GLOW.strength));
      } else {
        [cr, cg, cb] = blendColourRgb(rgb, _hotRgb, held || !showStress ? 0 : L.out[i * 4 + 3], L.state[b + 3]);
      }
      if (isSmart && sm && sm.behaviour === "photochromic") {
        const [r, g, bl] = lensTintRgb(materialById(mid).color, rigs.smart.lensDarkColour as string, sm.darkness ?? 0);
        cr = r; cg = g; cb = bl;
      } else if (isSmart && sm && sm.behaviour === "thermoelectric") {
        const [r, g, bl] = thermalColourRgb(L.state[b + 9]!, tuning.roomTemp, Math.max(tuning.roomTemp + 1, maxTemp), rigs.thermalColdColour, rigs.thermalHotColour);
        cr = r; cg = g; cb = bl;
      }
      // Most neighbours share a colour, so convert only when it changes.
      if (cr !== lastR || cg !== lastG || cb !== lastB) {
        _col.setRGB(cr, cg, cb, THREE.SRGBColorSpace);
        lastR = cr; lastG = cg; lastB = cb;
      }
      mesh.setColorAt(i, _col);

      if (L.nodeU[i * 4 + 1] === 2) { meanTopY += pos[i * 3 + 1]; topCount++; }
      else if (L.nodeU[i * 4 + 1] === 1) { meanBottomY += pos[i * 3 + 1]; bottomCount++; }
      maxTop = Math.max(maxTop, pos[i * 3 + 1]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    if (dust && dustMesh) {
      const now = performance.now();
      dust.step(Math.min(0.05, (now - dustLast) / 1000), ground);
      dustLast = now;
      _q.identity();
      dust.grains.forEach((g, n) => {
        _m.compose(_p.set(g.x, g.y, g.z), _q, _s.set(1, 1, 1));
        dustMesh!.setMatrixAt(n, _m);
        dustMesh!.setColorAt(n, _col.setRGB(g.rgb[0], g.rgb[1], g.rgb[2], THREE.SRGBColorSpace));
      });
      dustMesh.count = dust.grains.length;
      dustMesh.instanceMatrix.needsUpdate = true;
      if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
    }

    // furnace: inner walls glow with the block's surface temperature
    if (furnaceRig) {
      const glow = temperatureColourRgb([0.05, 0.05, 0.05], maxTemp === -Infinity ? 0 : maxTemp, rigs.heatStops);
      furnaceRig.glowMaterial.emissive.setRGB(glow[0], glow[1], glow[2], THREE.SRGBColorSpace);
    }
    // expansion: dial gauge needle follows the bar's growth (mm, times exaggeration)
    if (expansionRig) {
      let mStart = 0, nStart = 0, mEnd = 0, nEnd = 0;
      for (let i = 0; i < L.n; i++) {
        const cx = L.cell[i * 3]!;
        const x = L.state[i * STATE_STRIDE]!;
        if (cx === startX) { mStart += x; nStart++; }
        else if (cx === endX) { mEnd += x; nEnd++; }
      }
      const L0 = endX - startX;
      const growth = nStart && nEnd ? (mEnd / nEnd - mStart / nStart - L0) : 0;
      const mm = growth * L.h * 1000;
      expansionRig.needle.rotation.z = -mm * exaggeration * 0.3;
    }

    if (tension) {
      const topY = topCount ? meanTopY / topCount : height;
      tension.update(topY, bottomCount ? meanBottomY / bottomCount : 0);
    } else if (press) {
      press.setPlaten(maxTop + 0.5 + press.specimenLift);
    } else if (impact) {
      const edgeY = topCount ? meanTopY / topCount + 0.5 : height;
      impact.striker.position.y = edgeY + lift;
    } else if (hardness && scratch) {
      // The stylus rides at the groove's depth below the top, sliding along x.
      const vox = SCRATCH.h * 1000;
      const top = maxY - 0.5;
      hardness.indenter.position.x = SCRATCH.start + scratch.x / vox - 0.5;
      hardness.indenter.position.y = Math.max(0.5, top - (scratch.x > 0 ? scratch.depth / vox : 0)) + hardness.indenterH / 2;
      hardness.indenter.position.z = (maxZ - 1) / 2;
    } else if (hardness) {
      const tipY = topCount ? meanTopY / topCount + 0.5 : height;
      hardness.indenter.position.y = tipY + hardness.indenterH / 2;
      hardness.indenter.position.x = (maxX) / 2;
      hardness.indenter.position.z = (maxZ - 1) / 2;
    } else if (testbedRig) {
      // Building stands on the footing and follows it down.
      let meanX = 0, n2 = 0;
      for (let i = 0; i < L.n; i++) {
        if (L.nodeU[i * 4 + 1] !== 2) continue;
        meanX += pos[i * 3]; n2++;
      }
      const footingTop = topCount ? meanTopY / topCount + 0.5 : maxTop + 0.5;
      testbedRig.building.position.set(n2 ? meanX / n2 : maxX / 2, footingTop + 2.25, maxZ / 2);
    } else if (dropRig) {
      const edgeY = topCount ? meanTopY / topCount + 0.5 : height;
      // Weight's bottom follows the striker face; cylinder height 1.6.
      dropRig.weight.position.set((maxX - 1) / 2, edgeY + lift + 0.8, (maxZ - 1) / 2);
    }

    if (launcherRig) launcherRig.update((exp as ProjectileExperiment).projectile.ball);
    if (smartRig) smartRig.update(maxTop);
    if (mechRig) mechRig.update();
    if (bridgeRig) bridgeRig.update();
    if (helmetRig) {
      helmetRig.update(cut);
      mesh.position.y = helmetRig.lift();
    }
    if (furnitureRig) furnitureRig.update();
    if (vehicleRig) {
      vehicleRig.update();
      vehicleRig.place(mesh);
    }

    if (container && contentsMesh && containerRig) {
      // Contents box: inside the walls, from the cavity floor to the level.
      const [nx, , nz] = [container.nx, container.ny, container.nz];
      const height = Math.max(0, container.level - 1);
      const fraction = eatenFraction(container.lost, startingMass);
      const [cr, cg, cb] = tintContents(container.contents.colour, container.contents.rust, fraction);
      contentsMat!.color.setRGB(cr, cg, cb, THREE.SRGBColorSpace);
      contentsMesh.visible = height > 0.02;
      contentsMesh.scale.set(nx - 2, height, nz - 2);
      contentsMesh.position.set((nx - 1) / 2, 1 + height / 2, (nz - 1) / 2);

      // Stream of cubes while the contents pour.
      const now = Date.now();
      const dt = Math.min(0.1, (now - streamLast) / 1000 || 1 / 60);
      streamLast = now;
      const n = streamSpawnCount(container.flow, dt);
      if (n > 0 && container.holes.length) {
        const hole = container.holes[0]!;
        const hx = hole % nx, hy = Math.floor(hole / nx) % container.ny, hz = Math.floor(hole / (nx * container.ny));
        for (let s = 0; s < n; s++) {
          streamCubes.push({
            x: hx + 0.5 + (streamRand() - 0.5) * 0.6,
            y: hy + 0.5,
            z: hz + 0.5 + (streamRand() - 0.5) * 0.6,
            vy: 0, landed: false,
          });
        }
        streamCubes = capStream(streamCubes, STREAM_MAX);
      }
      if (streamMesh) {
        _q.identity();
        let k = 0;
        for (const c of streamCubes) {
          if (!c.landed) {
            c.vy -= 6 * dt;
            c.y += c.vy * dt;
            if (c.y <= 0.2) { c.y = 0.2; c.vy = 0; c.landed = true; }
          }
          _p.set(c.x, c.y, c.z);
          _s.set(1, 1, 1);
          _m.compose(_p, _q, _s);
          streamMesh.setMatrixAt(k++, _m);
        }
        streamMesh.count = k;
        streamMesh.instanceMatrix.needsUpdate = true;
        // Colour the cubes like the contents, but slightly darker.
        streamMat!.color.setRGB(cr * 0.9, cg * 0.9, cb * 0.9, THREE.SRGBColorSpace);
      }
    }
  }

  update(1);

  // Centre the model on the bench in x and z: it is built from voxel (0,0,0),
  // so a turned bench (facing pi) put a long bar off to one side.
  let ex = 0, ez = 0;
  for (let i = 0; i < L.n; i++) { ex = Math.max(ex, L.cell[i * 3]!); ez = Math.max(ez, L.cell[i * 3 + 2]!); }
  const inner = new THREE.Group();
  inner.position.set(-ex / 2, 0, -ez / 2);
  inner.add(...group.children);
  group.add(inner);
  // See-through parts (glass walls, water) would cast a solid shadow.
  inner.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m === mesh || m.parent === mesh) return;
    m.receiveShadow = true;
    m.castShadow = !(m.material as THREE.Material).transparent;
  });

  return {
    group,
    update,
    voxels: mesh,
    hidden,
    get showStress() { return showStress; },
    set showStress(on: boolean) { showStress = on; },
    get cut() { return cut; },
    set cut(on: boolean) { cut = on; },
    dispose() {
      voxels.dispose();
      tension?.dispose(); press?.dispose(); impact?.dispose(); hardness?.dispose(); scaleRig?.dispose();
      furnaceRig?.dispose(); expansionRig?.dispose(); hotplateRig?.dispose(); multimeterRig?.dispose();
      testbedRig?.dispose(); dropRig?.dispose(); launcherRig?.dispose(); containerRig?.dispose(); smartRig?.dispose(); mechRig?.dispose(); bridgeRig?.dispose(); helmetRig?.dispose(); vehicleRig?.dispose(); furnitureRig?.dispose();
      contentsMesh?.geometry.dispose(); contentsMat?.dispose();
      streamMesh?.geometry.dispose(); streamMat?.dispose();
      dustMesh?.geometry.dispose(); dustMat?.dispose();
    },
  };
}
