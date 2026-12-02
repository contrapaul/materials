import { STATE_STRIDE } from "../sim/lattice";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CpuSolver } from "../sim/cpu";
import { pressTest, tensileTest, type Experiment, type Sample } from "../sim/experiments";
import { createGpuSolver, MAX_STEPS_PER_BATCH, type GpuSolver } from "../sim/gpu";
import { MATERIALS, materialById } from "../sim/materials";
import type { StepParams } from "../sim/params";

// P0 spike page: one rig, one specimen, a live stress-strain graph and the
// solver's speed. Not the game: this is here to measure the solver.

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ui = {
  rig: $<HTMLSelectElement>("rig"),
  material: $<HTMLSelectElement>("material"),
  size: $<HTMLSelectElement>("size"),
  backend: $<HTMLSelectElement>("backend"),
  steps: $<HTMLInputElement>("steps"),
  stepsOut: $<HTMLOutputElement>("stepsOut"),
  rate: $<HTMLInputElement>("rate"),
  rateOut: $<HTMLOutputElement>("rateOut"),
  exag: $<HTMLSelectElement>("exag"),
  run: $<HTMLButtonElement>("run"),
  reset: $<HTMLButtonElement>("reset"),
  graph: $<HTMLCanvasElement>("graph"),
  stats: $<HTMLDListElement>("stats"),
};

const SIZES = {
  tensile: [["5 x 5 x 24 voxels", [5, 24]], ["8 x 8 x 48 voxels", [8, 48]], ["16 x 16 x 96 voxels", [16, 96]]],
  press: [["10 cubed (1,000)", [10]], ["20 cubed (8,000)", [20]], ["32 cubed (32,768)", [32]]],
} as const;

for (const m of MATERIALS) ui.material.add(new Option(m.name, String(m.id)));
const css = getComputedStyle(document.documentElement);
const token = (name: string) => new THREE.Color(css.getPropertyValue(name).trim());

// Scene, in lattice units (one voxel = 1).
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>("view"), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = token("--bg");
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
const controls = new OrbitControls(camera, renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x666655, 2));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(30, 60, 40);
scene.add(sun);
const machineMat = new THREE.MeshStandardMaterial({ color: 0x55595f, metalness: 0.3, roughness: 0.6 });
const platen = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), machineMat);
const anvil = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), machineMat);
scene.add(platen, anvil);

let exp: Experiment;
let cpu: CpuSolver | null = null;
let gpu: GpuSolver | null = null;
let mesh: THREE.InstancedMesh | null = null;
let samples: Sample[] = [];
let running = false;
let lastParams: StepParams | null = null;
let simSteps = 0;
let stepTimes: number[] = [];
let note = "";

function rate() {
  return 10 ** Number(ui.rate.value);
}

function fillSizes() {
  const list = SIZES[ui.rig.value as keyof typeof SIZES];
  ui.size.replaceChildren(...list.map(([label], i) => new Option(label, String(i))));
}

async function reset() {
  running = false;
  ui.run.textContent = "Run";
  gpu?.destroy();
  gpu = null;
  cpu = null;
  const id = Number(ui.material.value);
  const pick = SIZES[ui.rig.value as keyof typeof SIZES][Number(ui.size.value)][1] as readonly number[];
  if (ui.rig.value === "tensile") {
    const m = materialById(id);
    // Stop a little after a brittle break, or at 40% for ductile materials.
    const maxStrain = m.elongation > 0 ? 0.4 : 3 * m.uts / (m.E * 1e3);
    // Speed is scaled so every material takes about as long to test: glass
    // would otherwise snap inside the first frame.
    exp = tensileTest({ materialId: id, width: pick[0], length: pick[1], strainRate: rate() * maxStrain / 0.4, maxStrain });
  } else {
    const n = pick[0];
    exp = pressTest({ materialId: id, size: [n, n, n], squash: 0.4, strainRate: rate() * 5 });
  }
  samples = [];
  simSteps = 0;
  stepTimes = [];
  lastParams = null;
  note = "";
  if (ui.backend.value === "gpu") {
    gpu = await createGpuSolver(exp.lattice);
    if (!gpu) note = "WebGPU is not available here, so the CPU solver is running.";
  }
  if (!gpu) cpu = new CpuSolver(exp.lattice);
  buildMesh();
  frameCamera();
  draw();
  drawGraph();
  showStats(0);
}

function buildMesh() {
  if (mesh) {
    scene.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  const L = exp.lattice;
  mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.94, 0.94, 0.94), new THREE.MeshStandardMaterial({ roughness: 0.7 }), L.n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color());
  mesh.frustumCulled = false;
  scene.add(mesh);
}

function frameCamera() {
  const L = exp.lattice;
  let max = 0;
  for (let i = 0; i < L.n * 3; i++) max = Math.max(max, L.cell[i]);
  const centre = new THREE.Vector3();
  for (let i = 0; i < L.n; i++) centre.add(new THREE.Vector3(L.cell[i * 3], L.cell[i * 3 + 1], L.cell[i * 3 + 2]));
  centre.divideScalar(L.n);
  controls.target.copy(centre);
  camera.position.set(centre.x + max * 1.3, centre.y + max * 0.5, centre.z + max * 1.6);
  controls.update();
}

const tmp = new THREE.Matrix4();
const col = new THREE.Color();
function draw() {
  if (!mesh) return;
  const L = exp.lattice;
  const exag = Number(ui.exag.value);
  const base = new THREE.Color(materialById(Number(ui.material.value)).color);
  const hot = token("--hot"), broken = token("--broken"), held = token("--held");
  for (let i = 0; i < L.n; i++) {
    const b = i * STATE_STRIDE, c = i * 3;
    const x = L.cell[c] + (L.state[b] - L.cell[c]) * exag;
    const y = L.cell[c + 1] + (L.state[b + 1] - L.cell[c + 1]) * exag;
    const z = L.cell[c + 2] + (L.state[b + 2] - L.cell[c + 2]) * exag;
    tmp.makeTranslation(x, y, z);
    mesh.setMatrixAt(i, tmp);
    const util = Math.min(1, L.out[i * 4 + 3]);
    if (L.nodeU[i * 4 + 1] > 0) col.copy(held);
    else if (L.state[b + 3] > 0.15) col.copy(broken);
    else col.copy(base).lerp(hot, util * util);
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor!.needsUpdate = true;

  // The press: platen above, anvil below, both wider than the block.
  const isPress = exp.kind === "press";
  platen.visible = anvil.visible = isPress;
  if (isPress && lastParams) {
    let w = 0;
    for (let i = 0; i < L.n * 3; i++) w = Math.max(w, L.cell[i]);
    const span = w * 2 + 6, mid = w / 2;
    platen.scale.set(span, 2, span);
    platen.position.set(mid, Math.min(lastParams.platenY, w * 3) + 1, mid);
    anvil.scale.set(span, 2, span);
    anvil.position.set(mid, lastParams.floorY - 1.5, mid);
  }
}

function drawGraph() {
  const g = ui.graph.getContext("2d")!;
  const { width: W, height: H } = ui.graph;
  const pad = 34;
  g.clearRect(0, 0, W, H);
  const ink = css.getPropertyValue("--ink").trim();
  const muted = css.getPropertyValue("--muted").trim();
  const maxE = Math.max(1e-6, ...samples.map((s) => s.strain));
  const maxS = Math.max(1e-6, ...samples.map((s) => s.stress));
  g.strokeStyle = muted;
  g.fillStyle = muted;
  g.font = "11px system-ui";
  g.beginPath();
  g.moveTo(pad, 8);
  g.lineTo(pad, H - pad + 10);
  g.moveTo(pad - 4, H - pad);
  g.lineTo(W - 8, H - pad);
  g.stroke();
  g.fillText(`${fmt(maxS)} MPa`, 2, 14);
  g.fillText("stress", 2, H / 2);
  g.fillText(`strain ${fmt(maxE * 100)}%`, W - 90, H - 8);
  g.strokeStyle = ink;
  g.lineWidth = 1.5;
  g.beginPath();
  samples.forEach((s, i) => {
    const x = pad + (s.strain / maxE) * (W - pad - 10);
    const y = H - pad - (Math.max(0, s.stress) / maxS) * (H - pad - 10);
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.stroke();
}

function fmt(v: number) {
  return Number(v.toPrecision(2)).toLocaleString();
}

function showStats(fps: number) {
  const L = exp.lattice;
  const last = samples[samples.length - 1];
  const peak = samples.reduce((m, s) => Math.max(m, s.stress), 0);
  const sec = stepTimes.length ? stepTimes.reduce((a, b) => a + b, 0) / stepTimes.length : 0;
  const rows: [string, string][] = [
    ["Solver", gpu ? "WebGPU" : "CPU"],
    ["Voxels", L.n.toLocaleString()],
    ["Steps per second", sec ? Math.round(Number(ui.steps.value) / sec).toLocaleString() : "-"],
    ["Frames per second", fps ? fps.toFixed(0) : "-"],
    ["Simulated time", `${(simSteps * L.dt).toFixed(2)} s`],
    ["Strain", last ? `${fmt(last.strain * 100)}%` : "-"],
    ["Stress now", last ? `${fmt(last.stress)} MPa` : "-"],
    ["Peak stress", peak ? `${fmt(peak)} MPa` : "-"],
  ];
  if (note) rows.push(["Note", note]);
  ui.stats.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = v;
    return [dt, dd];
  }));
}

async function advance() {
  const n = Math.min(Number(ui.steps.value), MAX_STEPS_PER_BATCH);
  const batch: StepParams[] = [];
  for (let k = 0; k < n && !exp.done; k++) batch.push({ ...exp.next() });
  if (!batch.length) {
    running = false;
    ui.run.textContent = "Run";
    return;
  }
  const t0 = performance.now();
  if (gpu) await gpu.run(batch);
  else for (const p of batch) cpu!.step(p);
  stepTimes.push((performance.now() - t0) / 1000);
  if (stepTimes.length > 30) stepTimes.shift();
  simSteps += batch.length;
  lastParams = batch[batch.length - 1];
  samples.push(exp.read(exp.lattice.out));
}

let lastFrame = performance.now();
let fpsAvg = 0;
async function loop() {
  const now = performance.now();
  fpsAvg = fpsAvg * 0.9 + (1000 / Math.max(1, now - lastFrame)) * 0.1;
  lastFrame = now;
  if (running) {
    await advance();
    draw();
    drawGraph();
  }
  showStats(running ? fpsAvg : 0);
  resize();
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

function resize() {
  const w = innerWidth, h = innerHeight;
  if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}

ui.steps.addEventListener("input", () => (ui.stepsOut.value = ui.steps.value));
const showRate = () => (ui.rateOut.value = `${fmt(rate() * 100)}% of the full test per simulated second`);
ui.rate.addEventListener("input", showRate);
ui.rate.addEventListener("change", reset);
ui.rig.addEventListener("change", () => {
  fillSizes();
  reset();
});
for (const el of [ui.material, ui.size, ui.backend]) el.addEventListener("change", reset);
ui.exag.addEventListener("change", draw);
ui.run.addEventListener("click", () => {
  if (exp.done) return;
  running = !running;
  ui.run.textContent = running ? "Pause" : "Run";
});
ui.reset.addEventListener("click", reset);

// Debug and measurement hook for headless checks.
(window as unknown as { lab: object }).lab = {
  get exp() { return exp; },
  get samples() { return samples; },
  get backend() { return gpu ? "gpu" : "cpu"; },
  get stepSeconds() { return stepTimes; },
  start() { running = true; ui.run.textContent = "Pause"; },
  reset,
};

fillSizes();
showRate();
await reset();
loop();
