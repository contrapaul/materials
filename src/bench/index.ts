import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type RAPIER from "@dimforge/rapier3d-compat";
import { createDebris, type Debris, type DebrisPiece } from "../debris/index";
import { findIslands } from "../sim/islands";
import { benchTopFor } from "./top";
import { STATE_STRIDE } from "../sim/lattice";
import { hexToRgb } from "../specimen/maths";
import type { BenchDef, BenchSession, Prim } from "../core/types";
import { bendTest } from "../sim/bend";
import { mechanismTest, MECHANISMS } from "../sim/mechanisms";
import { bridgeTest } from "../sim/bridge";
import { helmetTest } from "../sim/helmet";
import { vehicleTest } from "../sim/vehicle";
import { CHAIR_DESIGNS, furnitureTest } from "../sim/furniture";
import { loadBuilt, openBridgeBuilder, saveBuilt } from "./builder";
import { tensileTest, pressTest, impactTest, hardnessTest, scaleTest, furnaceTest, expansionTest, hotplateTest, multimeterTest, testbedTest, dropTest, containerTest, layupTest, projectileTest, type Experiment, type Sample } from "../sim/experiments";
import { CpuSolver } from "../sim/cpu";
import { smartTest } from "../sim/smart";
import { createGpuSolver, MAX_STEPS_PER_BATCH, type GpuSolver } from "../sim/gpu";
import { createRigView } from "../specimen/index";
import { stillRig } from "../specimen/still";
import { BenchPanel, defaultMaterialId } from "./panel";
import { BENCH_VIEW, ENTER_SECONDS, backKey, interpolatePose, viewKey, type Pose } from "./camera";
import { readoutRows } from "./readouts";
import { HARDNESS_TESTS, DEFAULT_HARDNESS_TEST, SIZES, DEFAULT_FURNACE_T, DEFAULT_HOTPLATE_T, PROJECTILE_BALLS, DEFAULT_PROJECTILE_BALL, DEFAULT_PROJECTILE_SPEED, DEFAULT_TESTBED_FOUNDATION, DEFAULT_TESTBED_PRESSURE, DEFAULT_DROP_HEIGHT, DEFAULT_DROP_MASS, DEFAULT_CONTAINER_CONTENTS, DEFAULT_LAYUP_FIBRE, DEFAULT_LAYUP, DEFAULT_SMART_BEHAVIOUR, smartMaterials, smartDefaultChoice, DEFAULT_WORKING_LOAD, DEFAULT_MECHANISM_LOAD, DEFAULT_BRIDGE_LOAD, BUILT_DESIGN, RISING_LOAD, DEFAULT_HELMET_LINER, DEFAULT_HELMET_THICKNESS, DEFAULT_HELMET_HEIGHT, DEFAULT_VEHICLE_FRONT, DEFAULT_VEHICLE_CABIN, DEFAULT_VEHICLE_SPEED, DEFAULT_CHAIR, type ChairChoice } from "./options";
import type { Layup } from "../sim/experiments";
import { scratchTest } from "../sim/scratch";
import type { Behaviour } from "../sim/smart";
import type { StepParams } from "../sim/params";
import { materialById, type Finish } from "../sim/materials";
import { SAMPLE_UNITS } from "../sim/experiments";
import { measuresOf } from "../training/measures";
import type { FinishedRun } from "../training/notebook";
import { spotLight } from "../render/spot";
import { QUALITY } from "../render/quality";
import renderJson from "../../data/render.json";

// The bench keeper: tracks the active bench, moves the camera smoothly to its
// locked view, and runs the solver (WebGPU with a CPU fallback) behind the
// panel. Escape or E goes back (onBack).

const DEFAULT_REACH = 1.6;

type Solver = CpuSolver | GpuSolver;

export interface ActiveBench extends BenchSession {
  exp: Experiment;
  solver: Solver | null;
  gpu: GpuSolver | null;
  panel: BenchPanel;
  samples: Sample[];
  running: boolean;
  stepsPerFrame: number;
  exaggeration: number;
  enterStart: number;
  fromPose: Pose;
  toPose: Pose;
  materialId: number;
  sizeIndex: number;
  furnaceT: number;
  /** Hot plate temperature, C (P11). */
  plateT: number;
  /** Projectile bench (P11): index into PROJECTILE_BALLS, speed in m/s. */
  ballIndex: number;
  ballSpeed: number;
  /** Bending bench: index into BEAM_SECTIONS, working load in N. */
  beamSection: number;
  workingLoad: number;
  /** Mechanisms bench: index into MECHANISMS, load in kg. */
  mechSetup: number;
  mechLoad: number;
  /** Bridge scene: index into BRIDGE_DESIGNS, load on the cart in kg (RISING_LOAD: rises until it breaks). */
  bridgeDesign: number;
  bridgeLoad: number;
  /** Helmet scene: liner material name ("none" for a bare shell) and thickness, voxels. */
  liner: string;
  linerThickness: number;
  /** Vehicle scene: sheet thickness of nose and cabin, mm, and speed, km/h. */
  front: number;
  cabin: number;
  carSpeed: number;
  /** Furniture scene: its selects. */
  chair: ChairChoice;
  foundation: string;
  pressure: number;
  dropHeight: number;
  dropMass: number;
  contents: string;
  /** Layup rig: fibre id (0 for plain epoxy) and lay-up id ("0", "90", "0/90"). */
  fibreId: number;
  layup: Layup;
  /** Hardness bench: index into HARDNESS_TESTS (0 indents, the rest scratch). */
  hardnessTest: number;
  /** Smart rig: behaviour, its material and the choice index. */
  behaviour: Behaviour;
  smartMaterial: string;
  smartChoice: number;
  /** A GPU batch is in flight; no new one starts until it is read back. */
  gpuBusy?: boolean;
  /** This run's finish has been reported to onFinish (P7). */
  reported?: boolean;
  /** P11: pieces thrown off the specimen, and the release bookkeeping. */
  debris: Debris;
  released?: boolean;
  releasing?: boolean;
  lastFreeCheck?: number;
}

/** How often a "free" release looks for loose pieces, ms. */
const FREE_CHECK_MS = 100;

/** Steps per batch below the rig's fineStrain, so the elastic part of the
 *  curve (about 0.1% strain for steel) gets enough samples for the
 *  stiffness readout. */
const FINE_STEPS = 10;

/** What a bench is set to when you walk up to it. */
function defaultSetup(def: BenchDef) {
  return {
    materialId: defaultMaterialId(def.kind),
    sizeIndex: 0,
    fibreId: DEFAULT_LAYUP_FIBRE,
    layup: DEFAULT_LAYUP,
    hardnessTest: DEFAULT_HARDNESS_TEST,
    behaviour: DEFAULT_SMART_BEHAVIOUR,
    smartMaterial: smartMaterials(DEFAULT_SMART_BEHAVIOUR)[0]!,
    smartChoice: smartDefaultChoice(DEFAULT_SMART_BEHAVIOUR),
    furnaceT: DEFAULT_FURNACE_T,
    plateT: DEFAULT_HOTPLATE_T,
    ballIndex: DEFAULT_PROJECTILE_BALL,
    ballSpeed: DEFAULT_PROJECTILE_SPEED,
    beamSection: 0,
    workingLoad: DEFAULT_WORKING_LOAD,
    mechSetup: 0,
    mechLoad: DEFAULT_MECHANISM_LOAD,
    bridgeDesign: 0,
    bridgeLoad: DEFAULT_BRIDGE_LOAD,
    liner: DEFAULT_HELMET_LINER,
    linerThickness: DEFAULT_HELMET_THICKNESS,
    front: DEFAULT_VEHICLE_FRONT,
    cabin: DEFAULT_VEHICLE_CABIN,
    carSpeed: DEFAULT_VEHICLE_SPEED,
    chair: { ...DEFAULT_CHAIR },
    foundation: DEFAULT_TESTBED_FOUNDATION,
    pressure: DEFAULT_TESTBED_PRESSURE,
    dropHeight: def.kind === "helmet" ? DEFAULT_HELMET_HEIGHT : DEFAULT_DROP_HEIGHT,
    dropMass: DEFAULT_DROP_MASS,
    contents: DEFAULT_CONTAINER_CONTENTS,
  };
}

export class Benches {
  active: ActiveBench | null = null;
  readonly group = new THREE.Group();
  /** Called once when a run finishes (P7: the notebook and the checklist). */
  onFinish: ((run: FinishedRun) => void) | null = null;
  /** The free view, made once the camera has arrived at the bench. */
  private controls: OrbitControls | null = null;
  /** Stress colours on or off; kept from bench to bench. */
  private showStress = false;
  private cut = true;
  /** Over the bench in use. Always in the scene, dark when no bench is in
   *  use: adding a light would rebuild every shader as the bench opens. */
  private lamp = spotLight({ ...renderJson.lamp, intensity: 0 }, QUALITY.preset.shadows);

  /** Every bench's rig, frozen, so the room is not empty. The one in use is
   *  hidden while its live rig stands there. */
  private stills = new Map<string, THREE.Group>();
  /** The benches whose still rig is not made yet. */
  private toFreeze: BenchDef[];
  /** Something on a bench moved or changed since the last frame. */
  moving = false;
  /** Escape or E at a bench. The game sets this to leave and walk on. */
  onBack: (byEscape: boolean) => void = () => this.exit();

  constructor(
    readonly defs: BenchDef[],
    private scene: THREE.Scene,
    private physics: { world: RAPIER.World; rapier: typeof RAPIER; prims: readonly Prim[] },
  ) {
    this.toFreeze = [...defs];
    scene.add(this.group, this.lamp, this.lamp.target);
    window.addEventListener("keydown", (e) => {
      if (this.active && !e.repeat && backKey(e.key, e.code, (e.target as Element)?.tagName?.toLowerCase() ?? "")) {
        e.preventDefault();
        this.onBack(e.key === "Escape");
      }
      else if (this.controls && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement)) {
        const step = viewKey(e.code);
        if (!step) return;
        e.preventDefault();
        const c = this.controls;
        const offset = c.object.position.clone().sub(c.target);
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta += step.turn;
        sph.phi += step.tilt;
        sph.radius *= step.zoom;
        c.object.position.copy(c.target).add(offset.setFromSpherical(sph));
        c.update(); // clamps distance and tilt to the limits
      }
    });
  }

  /** The nearest bench within reach of the player's feet, or null. */
  nearest(feet: THREE.Vector3): BenchDef | null {
    let best: BenchDef | null = null;
    let bestD = Infinity;
    for (const d of this.defs) {
      const dist = Math.hypot(d.pos[0] - feet.x, d.pos[2] - feet.z);
      if (dist <= (d.reach ?? DEFAULT_REACH) && dist < bestD) { best = d; bestD = dist; }
    }
    return best;
  }

  /** camera: where the view is now, so the bench eases from there. */
  enter(def: BenchDef, camera: THREE.PerspectiveCamera) {
    if (this.active) this.exit();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const from: Pose = {
      pos: [camera.position.x, camera.position.y, camera.position.z],
      target: [camera.position.x + dir.x * 2, camera.position.y + dir.y * 2, camera.position.z + dir.z * 2],
    };
    const to = this.benchPose(def);
    const panel = new BenchPanel(
      def.kind,
      defaultMaterialId(def.kind),
      0,
      {
        onMaterial: (id) => { this.active && (this.active.materialId = id); this.rebuild(); },
        onFibre: (id) => { this.active && (this.active.fibreId = id); this.rebuild(); },
        onLayup: (layup) => { this.active && (this.active.layup = layup); this.rebuild(); },
        onBehaviour: (behaviour) => {
          this.active && (this.active.behaviour = behaviour);
          this.active && (this.active.smartMaterial = smartMaterials(behaviour)[0]!);
          this.active && (this.active.smartChoice = smartDefaultChoice(behaviour));
          this.rebuild();
        },
        onSmartMaterial: (material) => { this.active && (this.active.smartMaterial = material); this.rebuild(); },
        onSmartChoice: (choice) => { this.active && (this.active.smartChoice = choice); this.rebuild(); },
        onHardnessTest: (i) => { this.active && (this.active.hardnessTest = i); this.rebuild(); },
        onSize: (i) => { this.active && (this.active.sizeIndex = i); this.rebuild(); },
        onSteps: (n) => { this.active && (this.active.stepsPerFrame = n); },
        onFurnaceT: (v) => { this.active && (this.active.furnaceT = v); this.rebuild(); },
        onPlateT: (v) => { this.active && (this.active.plateT = v); this.rebuild(); },
        onBall: (i) => { this.active && (this.active.ballIndex = i); this.rebuild(); },
        onSpeed: (v) => {
          if (this.active?.def.kind === "vehicle") this.active.carSpeed = v;
          else if (this.active) this.active.ballSpeed = v;
          this.rebuild();
        },
        onFront: (mm) => { this.active && (this.active.front = mm); this.rebuild(); },
        onChair: (key, v) => { this.active && (this.active.chair[key] = v); this.rebuild(); },
        onCabin: (mm) => { this.active && (this.active.cabin = mm); this.rebuild(); },
        onSection: (i) => { this.active && (this.active.beamSection = i); this.rebuild(); },
        onWorkingLoad: (n) => { this.active && (this.active.workingLoad = n); this.rebuild(); },
        onMechanism: (i) => { this.active && (this.active.mechSetup = i); this.rebuild(); },
        onLoad: (kg) => {
          if (this.active?.def.kind === "bridge") this.active.bridgeLoad = kg;
          else if (this.active) this.active.mechLoad = kg;
          this.rebuild();
        },
        onDesign: (i) => { this.active && (this.active.bridgeDesign = i); this.rebuild(); },
        onBuild: (built) => openBridgeBuilder(loadBuilt(), (members) => {
          saveBuilt(members);
          if (!this.active) return;
          this.active.bridgeDesign = BUILT_DESIGN;
          built();
          this.rebuild();
        }),
        onFoundation: (id) => { this.active && (this.active.foundation = id); this.rebuild(); },
        onPressure: (kPa) => { this.active && (this.active.pressure = kPa); this.rebuild(); },
        onHeight: (m) => { this.active && (this.active.dropHeight = m); this.rebuild(); },
        onMass: (kg) => { this.active && (this.active.dropMass = kg); this.rebuild(); },
        onContents: (id) => { this.active && (this.active.contents = id); this.rebuild(); },
        onExaggeration: (v) => { this.active && (this.active.exaggeration = v); },
        onLiner: (name) => { this.active && (this.active.liner = name); this.rebuild(); },
        onThickness: (t) => { this.active && (this.active.linerThickness = t); this.rebuild(); },
        onCut: (on) => { this.cut = on; if (this.active?.view) this.active.view.cut = on; },
        onShowStress: (on) => { this.showStress = on; if (this.active?.view) this.active.view.showStress = on; },
        onStart: () => { this.active && this.toggleRun(); },
        onReset: () => this.rebuild(),
      },
      DEFAULT_FURNACE_T,
      {
        fibreId: DEFAULT_LAYUP_FIBRE,
        layup: DEFAULT_LAYUP,
        behaviour: DEFAULT_SMART_BEHAVIOUR,
        smartMaterial: smartMaterials(DEFAULT_SMART_BEHAVIOUR)[0]!,
        smartChoice: smartDefaultChoice(DEFAULT_SMART_BEHAVIOUR),
        showStress: this.showStress,
        cut: this.cut,
      },
    );
    this.active = {
      def,
      view: null,
      exp: null as unknown as Experiment,
      solver: null,
      gpu: null,
      panel,
      samples: [],
      running: false,
      stepsPerFrame: 120,
      exaggeration: 1,
      enterStart: performance.now(),
      fromPose: from,
      toPose: to,
      ...defaultSetup(def),
      debris: createDebris(this.physics.world, this.physics.rapier, this.scene, benchTopFor(def, this.physics.prims)),
    };
    const [right, up, front] = renderJson.lamp.offset as [number, number, number];
    const c = Math.cos(def.facing), s = Math.sin(def.facing);
    this.lamp.position.set(def.pos[0] + right * c + front * s, def.pos[1] + up, def.pos[2] - right * s + front * c);
    this.lamp.target.position.set(...def.pos);
    this.lamp.intensity = renderJson.lamp.intensity;
    this.showStill(def.id, false);
    document.body.classList.add("in-bench");
    document.body.append(panel.element);
    this.rebuild();
  }

  exit() {
    const a = this.active;
    if (!a) return;
    if (a.gpu) a.gpu.destroy();
    if (a.view) { this.group.remove(a.view.group); a.view.dispose(); }
    a.debris.dispose();
    a.panel.hide();
    this.lamp.intensity = 0;
    this.showStill(a.def.id, true);
    document.body.classList.remove("in-bench");
    this.controls?.dispose();
    this.controls = null;
    this.active = null;
  }

  /** Steps the active test; call once per render frame. */
  update() {
    const a = this.active;
    this.moving = a !== null || this.toFreeze.length > 0;
    if (!a) { this.freezeNext(); return; }
    if (a.exp.solverless) {
      if (a.running && !a.exp.done) {
        a.exp.next();
        a.samples.push(a.exp.read(a.exp.lattice.out));
      }
    } else if (a.running && !a.exp.done && a.solver && !a.gpuBusy) {
      const strain = a.samples.length ? a.samples[a.samples.length - 1]!.strain : 0;
      let n = Math.min(a.stepsPerFrame, MAX_STEPS_PER_BATCH, a.exp.maxBatch ?? Infinity);
      if (strain < (a.exp.fineStrain ?? 0)) n = Math.min(n, FINE_STEPS);
      const batch: StepParams[] = [];
      // next() reuses one params object, so each step gets a copy.
      for (let i = 0; i < n && !a.exp.done; i++) batch.push({ ...a.exp.next() });
      if (batch.length) {
        if (a.gpu) void this.runGpu(a, batch);
        else {
          for (const p of batch) (a.solver as CpuSolver).step(p);
          a.samples.push(a.exp.read(a.exp.lattice.out));
          a.exp.cuts?.splice(0); // already cut in lattice.nbr, which the CPU solver steps
        }
      }
    }
    this.checkRelease(a);
    a.debris.update();
    if (a.view) a.view.update(a.exaggeration);
    this.refreshPanel(a);
    if (a.exp.done && !a.reported && !a.gpuBusy && a.samples.length) {
      a.reported = true;
      this.onFinish?.(finishedRun(a));
    }
  }

  /** Eases the camera from the pose captured at enter to the bench's view,
   *  then hands it to the free view (drag, wheel, pinch, arrows, + and -)
   *  on `dom`, which moves it from there until the bench is left. */
  placeCamera(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    const a = this.active;
    if (!a || this.controls) return;
    const t = (performance.now() - a.enterStart) / 1000 / ENTER_SECONDS;
    const pose = t >= 1 ? a.toPose : interpolatePose(a.fromPose, a.toPose, t);
    camera.position.set(...pose.pos);
    camera.lookAt(...pose.target);
    if (t < 1) return;
    const c = new OrbitControls(camera, dom);
    c.target.set(...pose.target);
    c.minDistance = BENCH_VIEW.minDistance;
    c.maxDistance = BENCH_VIEW.maxDistance;
    c.maxPolarAngle = BENCH_VIEW.maxPolarAngle;
    c.update();
    this.controls = c;
  }

  /** Makes one bench's still rig; one a frame, so the game starts at once.
   *  Never while a bench is in use: the car's and the chair's made-up sheet
   *  materials share ids. */
  private freezeNext() {
    const def = this.toFreeze.shift();
    if (!def) return;
    const setup = defaultSetup(def);
    const exp = this.makeExperiment(def, setup.materialId, setup.sizeIndex, setup.furnaceT, setup);
    const view = createRigView(exp);
    const still = stillRig(view, exp.lattice);
    view.dispose();
    still.position.set(...def.pos);
    still.rotation.y = def.facing;
    this.group.add(still);
    this.stills.set(def.id, still);
  }

  private showStill(id: string, on: boolean) {
    const still = this.stills.get(id);
    if (still) still.visible = on;
  }

  private benchPose(def: BenchDef): Pose {
    const c = def.camera ?? defaultCamera(def);
    return { pos: [c.pos[0], c.pos[1], c.pos[2]], target: [c.target[0], c.target[1], c.target[2]] };
  }

  private rebuild() {
    const a = this.active;
    if (!a) return;
    if (a.gpu) { a.gpu.destroy(); a.gpu = null; }
    if (a.view) { this.group.remove(a.view.group); a.view.dispose(); }
    const exp = this.makeExperiment(a.def, a.materialId, a.sizeIndex, a.furnaceT, a);
    const view = createRigView(exp);
    view.showStress = this.showStress;
    view.cut = this.cut;
    view.group.position.set(...a.def.pos);
    view.group.rotation.y = a.def.facing;
    this.group.add(view.group);
    a.exp = exp;
    a.view = view;
    a.samples = [];
    a.reported = false;
    a.released = false;
    a.debris.clear();
    a.running = false;
    a.panel.setRunning(false);
    a.panel.drawGraph([]);
    a.panel.setStats([]);
    a.solver = null;
    a.gpu = null;
    if (exp.solverless) {
      a.solver = null;
      a.gpu = null;
      return;
    }
    createGpuSolver(exp.lattice).then((g) => {
      if (this.active !== a) return;
      a.gpu = g;
      a.solver = g ?? new CpuSolver(exp.lattice);
    });
  }

  private toggleRun() {
    const a = this.active;
    if (!a || a.exp.done) return;
    a.running = !a.running;
    a.panel.setRunning(a.running);
  }

  private refreshPanel(a: ActiveBench) {
    a.panel.setGraphUnits(a.exp.units ?? null);
    a.panel.drawGraph(a.samples);
    const rows = readoutRows({
      kind: a.def.kind,
      samples: a.samples,
      area: a.exp.specimen.area,
      volume: a.exp.specimen.volume,
      done: a.exp.done,
      solver: a.exp.solverless ? "rules" : a.gpu ? "WebGPU" : a.solver ? "CPU" : "starting",
      furnaceT: a.furnaceT,
      foundation: a.foundation,
      dropMass: a.dropMass,
      dropHeight: a.dropHeight,
      fibreId: a.fibreId,
      layup: a.layup,
    }, a.exp);
    a.panel.setStats(rows);
  }

  /** P11: hands broken-off pieces to debris when the experiment asks. */
  private checkRelease(a: ActiveBench) {
    const mode = a.exp.release;
    if (!mode || a.released || a.releasing || !a.view) return;
    // Both look while the GPU works (the bond copy queues behind the batch
    // in flight).
    if (a.running) {
      const now = performance.now();
      if (now - (a.lastFreeCheck ?? 0) < FREE_CHECK_MS) return;
      a.lastFreeCheck = now;
      void this.releasePieces(a);
    }
  }

  /** "split": every piece once there are two or more. "free": only loose
   *  pieces, never one holding a driven node, nor the largest. Brittle
   *  voxels on crack faces also throw chips. */
  private async releasePieces(a: ActiveBench) {
    a.releasing = true;
    try {
      if (a.gpu) await a.gpu.readBonds();
      if (this.active !== a || !a.view) return;
      const L = a.exp.lattice;
      const hidden = a.view.hidden;
      const pieces: DebrisPiece[] = [];
      const islands = findIslands(L);
      const all = a.exp.release === "split";
      if (all && islands.length < 2) return;
      const chips: [number, number, number][] = [];
      const chipColours: [number, number, number][] = [];
      islands.forEach((isl, k) => {
        if (hidden[isl.nodes[0]!]) return;
        if (!all && (isl.pinned || k === 0)) return;
        const positions: [number, number, number][] = [];
        const colours: [number, number, number][] = [];
        const finishes: Finish[] = [];
        for (const i of isl.nodes) {
          const b = i * STATE_STRIDE;
          const m = materialById(L.nodeU[i * 4]!);
          positions.push([L.state[b]!, L.state[b + 1]!, L.state[b + 2]!]);
          colours.push(hexToRgb(m.color));
          finishes.push(m.finish);
          hidden[i] = 1;
          // Cracked (some bonds broken) and brittle: chips fly off the face.
          if (m.elongation === 0 && L.state[b + 3]! > 0) {
            chips.push(positions[positions.length - 1]!);
            chipColours.push(colours[colours.length - 1]!);
          }
        }
        const toLattice = 1 / L.h;
        const v = a.exp.throw?.(isl) ?? isl.velocity;
        a.exp.detach?.(isl.nodes);
        pieces.push({
          positions, colours, finishes, mass: isl.mass,
          velocity: [v[0] * toLattice, v[1] * toLattice, v[2] * toLattice],
          spin: isl.spin,
        });
      });
      if (pieces.length) {
        a.view.voxels.updateWorldMatrix(true, false);
        a.debris.release(pieces, a.view.voxels.matrixWorld);
        if (chips.length) a.debris.chip(chips, chipColours, a.view.voxels.matrixWorld);
      }
      // The last look once the run is over; nothing more comes loose.
      if (all || a.exp.done) a.released = true;
    } finally {
      a.releasing = false;
    }
  }

  private async runGpu(a: ActiveBench, batch: StepParams[]) {
    a.gpuBusy = true;
    try {
      await a.gpu!.run(batch);
      if (this.active !== a) return;
      a.samples.push(a.exp.read(a.exp.lattice.out));
      if (a.exp.nodeUChanged) { a.gpu!.writeNodeU(); a.exp.nodeUChanged = false; }
      if (a.exp.nodeFChanged) { a.gpu!.writeNodeF(); a.exp.nodeFChanged = false; }
      // The curve broke the specimen: cut the same bonds in the GPU's copy,
      // keeping any the GPU has broken on its own.
      const cuts = a.exp.cuts?.splice(0) ?? [];
      if (cuts.length) {
        await a.gpu!.readBonds();
        if (this.active !== a) return;
        for (const k of cuts) a.exp.lattice.nbr[k] = -1;
        a.gpu!.writeBonds();
      }
    } catch {
      // Fall through: keep running on whatever the last readback gave us.
    } finally {
      a.gpuBusy = false;
    }
  }

  private makeExperiment(def: BenchDef, materialId: number, sizeIndex: number, furnaceT = DEFAULT_FURNACE_T, opts?: ReturnType<typeof defaultSetup>): Experiment {
    if (def.kind === "tensile") {
      const pick = (SIZES.tensile[sizeIndex] ?? SIZES.tensile[0]);
      return tensileTest({ materialId, width: pick[1][0], length: pick[1][1] });
    }
    if (def.kind === "impact") {
      const pick = SIZES.impact[sizeIndex] ?? SIZES.impact[0];
      return impactTest({ materialId, size: [...pick[1]] as [number, number, number] });
    }
    if (def.kind === "hardness") {
      const load = HARDNESS_TESTS[opts?.hardnessTest ?? DEFAULT_HARDNESS_TEST]?.load ?? null;
      if (load !== null) return scratchTest({ materialId, load });
      const pick = SIZES.hardness[sizeIndex] ?? SIZES.hardness[0];
      return hardnessTest({ materialId, size: [...pick[1]] as [number, number, number] });
    }
    if (def.kind === "scale") {
      const pick = SIZES.scale[sizeIndex] ?? SIZES.scale[0];
      return scaleTest({ materialId, size: pick[1][0] });
    }
    if (def.kind === "furnace") {
      const pick = SIZES.furnace[sizeIndex] ?? SIZES.furnace[0];
      return furnaceTest({ materialId, size: pick[1][0], furnaceT });
    }
    if (def.kind === "expansion") {
      const pick = SIZES.expansion[sizeIndex] ?? SIZES.expansion[0];
      return expansionTest({ materialId, length: pick[1][0] });
    }
    if (def.kind === "projectile") {
      const pick = SIZES.projectile[sizeIndex] ?? SIZES.projectile[0];
      const ball = PROJECTILE_BALLS[opts?.ballIndex ?? DEFAULT_PROJECTILE_BALL] ?? PROJECTILE_BALLS[DEFAULT_PROJECTILE_BALL];
      return projectileTest({ materialId, thickness: pick[1][0], radius: ball.radius, mass: ball.mass, speed: opts?.ballSpeed ?? DEFAULT_PROJECTILE_SPEED });
    }
    if (def.kind === "helmet") {
      return helmetTest({ materialId, liner: opts?.liner ?? DEFAULT_HELMET_LINER, thickness: opts?.linerThickness ?? DEFAULT_HELMET_THICKNESS, height: opts?.dropHeight ?? DEFAULT_HELMET_HEIGHT });
    }
    if (def.kind === "furniture") {
      const c = opts?.chair ?? DEFAULT_CHAIR;
      return furnitureTest({ materialId, ...c, rising: c.load === RISING_LOAD });
    }
    if (def.kind === "vehicle") {
      return vehicleTest({ materialId, front: opts?.front ?? DEFAULT_VEHICLE_FRONT, cabin: opts?.cabin ?? DEFAULT_VEHICLE_CABIN, speed: opts?.carSpeed ?? DEFAULT_VEHICLE_SPEED });
    }
    if (def.kind === "bridge") {
      const design = opts?.bridgeDesign ?? 0;
      const load = opts?.bridgeLoad ?? DEFAULT_BRIDGE_LOAD;
      return bridgeTest({ materialId, design, custom: design === BUILT_DESIGN ? loadBuilt() : undefined, load, rising: load === RISING_LOAD });
    }
    if (def.kind === "mechanism") return mechanismTest({ setup: opts?.mechSetup ?? 0, load: opts?.mechLoad ?? DEFAULT_MECHANISM_LOAD });
    if (def.kind === "bend") return bendTest({ materialId, section: opts?.beamSection ?? 0, workingLoad: opts?.workingLoad ?? DEFAULT_WORKING_LOAD });
    if (def.kind === "hotplate") {
      const pick = SIZES.hotplate[sizeIndex] ?? SIZES.hotplate[0];
      return hotplateTest({ materialId, length: pick[1][0], plateT: opts?.plateT ?? DEFAULT_HOTPLATE_T });
    }
    if (def.kind === "multimeter") {
      const pick = SIZES.multimeter[sizeIndex] ?? SIZES.multimeter[0];
      return multimeterTest({ materialId, size: [...pick[1]] as [number, number, number] });
    }
    // P5 stubs (lead): the bench role adds options, readouts and the
    // solverless loop for the container.
    if (def.kind === "testbed") return testbedTest({ foundation: (opts?.foundation ?? DEFAULT_TESTBED_FOUNDATION) as import("../sim/experiments").Foundation, pressure: opts?.pressure ?? DEFAULT_TESTBED_PRESSURE, bed: [...SIZES.testbed[0][1]] as [number, number] });
    if (def.kind === "drop") return dropTest({ materialId, size: [...SIZES.drop[0][1]] as [number, number, number], height: opts?.dropHeight ?? DEFAULT_DROP_HEIGHT, mass: opts?.dropMass ?? DEFAULT_DROP_MASS });
    if (def.kind === "container") return containerTest({ materialId, contents: opts?.contents ?? DEFAULT_CONTAINER_CONTENTS, size: [...SIZES.container[0][1]] as [number, number, number] });
    // P6 stubs (lead): the bench role adds the options and readouts.
    if (def.kind === "layup") return layupTest({ fibreId: opts?.fibreId ?? DEFAULT_LAYUP_FIBRE, layup: opts?.layup ?? DEFAULT_LAYUP });
    if (def.kind === "smart") return smartTest({ behaviour: opts?.behaviour ?? DEFAULT_SMART_BEHAVIOUR, material: opts?.smartMaterial, choice: opts?.smartChoice });
    const pick = (SIZES.press[sizeIndex] ?? SIZES.press[0]);
    return pressTest({ materialId, size: [pick[1][0], pick[1][0], pick[1][0]] });
  }
}

/** In front of and above the bench top, looking at it. */
export function defaultCamera(d: BenchDef) {
  const back = 0.9;
  return {
    pos: [d.pos[0] + Math.sin(d.facing) * back, d.pos[1] + 0.45, d.pos[2] + Math.cos(d.facing) * back] as [number, number, number],
    target: [d.pos[0], d.pos[1] + 0.12, d.pos[2]] as [number, number, number],
  };
}


/** What a finished run tested and how, for the notebook (P7). The settings
 *  are read from the panel's selects, so every kind reports them. */
export function finishedRun(a: ActiveBench): FinishedRun {
  const kind = a.def.kind;
  const subject =
    kind === "testbed" ? a.foundation
    : kind === "layup" ? (a.fibreId ? `${materialById(a.fibreId).name} ${a.layup}` : "epoxy")
    : kind === "smart" ? a.smartMaterial
    : kind === "helmet" ? `${materialById(a.materialId).name} shell, ${a.liner === "none" ? "no liner" : `${a.liner} liner`}`
    : kind === "furniture" ? `${materialById(a.materialId).name}, ${CHAIR_DESIGNS[a.chair.design]!.label.toLowerCase()}`
    : kind === "vehicle" ? `${materialById(a.materialId).name} car`
    : kind === "mechanism" ? MECHANISMS[a.mechSetup]?.label ?? "mechanism"
    : materialById(a.materialId).name;
  const options: Record<string, string> = {};
  for (const label of a.panel.element.querySelectorAll("label")) {
    const select = label.querySelector("select");
    const name = label.firstChild?.textContent?.trim();
    if (!select || !name || label.hidden || name === "Movement exaggeration") continue;
    options[name] = select.selectedOptions[0]?.text ?? select.value;
  }
  return {
    bench: a.def.id,
    kind,
    subject,
    options,
    measures: measuresOf(a.exp, a.samples),
    samples: a.samples,
    units: a.exp.units ?? SAMPLE_UNITS[kind],
  };
}
