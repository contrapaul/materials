import { BENCH_MATERIALS, FAMILIES, materialByName } from "../sim/materials";
import { SAMPLE_UNITS, type Sample } from "../sim/experiments";
import { graphWindow, graphPoint } from "./graph";
import { SIZES, EXAGERATIONS, HARDNESS_TESTS, DEFAULT_HARDNESS_TEST, FURNACE_TEMPS, DEFAULT_FURNACE_T, HOTPLATE_TEMPS, DEFAULT_HOTPLATE_T, TESTBED_FOUNDATIONS, TESTBED_PRESSURES, DEFAULT_TESTBED_FOUNDATION, DEFAULT_TESTBED_PRESSURE, DROP_HEIGHTS, DROP_MASSES, DEFAULT_DROP_HEIGHT, DEFAULT_DROP_MASS, CONTAINER_CONTENTS, DEFAULT_CONTAINER_CONTENTS, LAYUP_FIBRES, DEFAULT_LAYUP_FIBRE, LAYUP_CHOICES, DEFAULT_LAYUP, SMART_BEHAVIOURS, DEFAULT_SMART_BEHAVIOUR, smartMaterials, smartChoices, smartDefaultChoice, PROJECTILE_BALLS, DEFAULT_PROJECTILE_BALL, PROJECTILE_SPEEDS, DEFAULT_PROJECTILE_SPEED, BEAM_CHOICES, WORKING_LOADS, DEFAULT_WORKING_LOAD, MECHANISM_CHOICES, MECHANISM_LOADS, DEFAULT_MECHANISM_LOAD, BRIDGE_CHOICES, BRIDGE_LOADS, DEFAULT_BRIDGE_LOAD, BUILT_DESIGN, RISING_LOAD, RISING_LABEL, HELMET_LINERS, DEFAULT_HELMET_LINER, HELMET_THICKNESSES, DEFAULT_HELMET_THICKNESS, HELMET_HEIGHTS, DEFAULT_HELMET_HEIGHT, VEHICLE_FRONTS, DEFAULT_VEHICLE_FRONT, VEHICLE_CABINS, DEFAULT_VEHICLE_CABIN, VEHICLE_SPEEDS, DEFAULT_VEHICLE_SPEED, CHAIR_SELECTS, DEFAULT_CHAIR, type ChairChoice } from "./options";
import type { Behaviour } from "../sim/smart";
import type { Layup } from "../sim/experiments";
import type { BenchKind } from "../core/types";
import "./bench.css";

// The bench panel: controls and readouts for the active test. DOM only; the
// bench (src/bench/index.ts) owns the experiment and calls these methods.

export interface PanelCallbacks {
  onMaterial(id: number): void;
  onSize(index: number): void;
  onSteps(n: number): void;
  onExaggeration(value: number): void;
  onShowStress?(on: boolean): void;
  onFurnaceT?(value: number): void;
  onPlateT?(value: number): void;
  /** Projectile bench (P11): index into PROJECTILE_BALLS, speed in m/s. */
  onBall?(index: number): void;
  onSpeed?(mps: number): void;
  /** Bending bench: index into BEAM_SECTIONS, working load in N. */
  onSection?(index: number): void;
  onWorkingLoad?(n: number): void;
  /** Mechanisms bench: index into MECHANISMS, load in kg. */
  onMechanism?(index: number): void;
  onLoad?(kg: number): void;
  /** Bridge scene: index into BRIDGE_DESIGNS (the load is onLoad). */
  onDesign?(index: number): void;
  /** Bridge scene: open the builder; built() once the design is saved. */
  onBuild?(built: () => void): void;
  /** Helmet scene: liner material name, thickness in voxels (the drop is
   *  onHeight), and the cut-away view. */
  onLiner?(name: string): void;
  onThickness?(voxels: number): void;
  onCut?(on: boolean): void;
  /** Vehicle scene: sheet thickness of nose and cabin, mm (the speed is
   *  onSpeed, km/h). */
  onFront?(mm: number): void;
  onCabin?(mm: number): void;
  /** Furniture scene: one of its selects changed. */
  onChair?(key: keyof ChairChoice, value: number): void;
  onFoundation?(id: string): void;
  onPressure?(kPa: number): void;
  onHeight?(m: number): void;
  onMass?(kg: number): void;
  onContents?(id: string): void;
  onFibre?(id: number): void;
  onLayup?(layup: Layup): void;
  onBehaviour?(behaviour: Behaviour): void;
  onSmartMaterial?(material: string): void;
  onSmartChoice?(choice: number): void;
  onHardnessTest?(index: number): void;
  onStart(): void;
  onReset(): void;
}

export interface PanelInitial {
  fibreId?: number;
  layup?: Layup;
  behaviour?: Behaviour;
  smartMaterial?: string;
  smartChoice?: number;
  showStress?: boolean;
  cut?: boolean;
}

export class BenchPanel {
  readonly element: HTMLElement;
  private canvas: HTMLCanvasElement;
  private graph: CanvasRenderingContext2D;
  private statsEl: HTMLDListElement;
  private runButton: HTMLButtonElement;

  private fibreId: number;
  private layup: Layup;
  private behaviour: Behaviour;
  private smartMaterial: string;
  private smartChoice: number;
  private smartSection: HTMLDivElement | null = null;
  private exagLabel: HTMLLabelElement | null = null;
  private graphUnits: { x: string; y: string } | null = null;

  constructor(
    readonly kind: BenchKind,
    defaultMaterialId: number,
    defaultSize: number,
    cb: PanelCallbacks,
    private furnaceT: number = DEFAULT_FURNACE_T,
    initial: PanelInitial = {},
  ) {
    this.fibreId = initial.fibreId ?? DEFAULT_LAYUP_FIBRE;
    this.layup = initial.layup ?? DEFAULT_LAYUP;
    this.behaviour = initial.behaviour ?? DEFAULT_SMART_BEHAVIOUR;
    this.smartMaterial = initial.smartMaterial ?? smartMaterials(this.behaviour)[0]!;
    this.smartChoice = initial.smartChoice ?? smartDefaultChoice(this.behaviour);
    const el = document.createElement("div");
    el.className = "bench-panel";
    const title = document.createElement("h2");
    title.textContent = TITLES[kind];
    el.append(title);

    // The testbed footing is always steel, and the lay-up and smart rigs
    // have their own selects, so they have no material select.
    if (kind !== "testbed" && kind !== "layup" && kind !== "smart" && kind !== "mechanism") {
      const matLabel = label(kind === "helmet" ? "Shell" : kind === "vehicle" ? "Body" : "Material");
      const mat = selectbox();
      // Grouped by family (P8): the list is long.
      for (const fam of FAMILIES) {
        const ms = BENCH_MATERIALS.filter((m) => m.family === fam);
        if (!ms.length) continue;
        const g = document.createElement("optgroup");
        g.label = fam;
        for (const m of ms) g.append(option(m.name, String(m.id)));
        mat.append(g);
      }
      mat.value = String(defaultMaterialId);
      mat.addEventListener("change", () => cb.onMaterial(Number(mat.value)));
      matLabel.append(mat);
      el.append(matLabel);
    }

    if (kind === "testbed") {
      const fLabel = label("Foundation");
      const f = selectbox();
      for (const o of TESTBED_FOUNDATIONS) f.add(option(o.label, o.id));
      f.value = DEFAULT_TESTBED_FOUNDATION;
      f.addEventListener("change", () => cb.onFoundation?.(f.value));
      fLabel.append(f);
      el.append(fLabel);
      const pLabel = label("Building pressure");
      const p = selectbox();
      for (const v of TESTBED_PRESSURES) p.add(option(`${v} kPa`, String(v)));
      p.value = String(DEFAULT_TESTBED_PRESSURE);
      p.addEventListener("change", () => cb.onPressure?.(Number(p.value)));
      pLabel.append(p);
      el.append(pLabel);
    }

    if (kind === "helmet" || kind === "vehicle" || kind === "furniture") {
      const pick = (name: string, options: [string, string][], value: string, change: (v: string) => void) => {
        const l = label(name);
        const s = selectbox();
        for (const [text, v] of options) s.add(option(text, v));
        s.value = value;
        s.addEventListener("change", () => change(s.value));
        l.append(s);
        el.append(l);
      };
      if (kind === "furniture") {
        for (const s of CHAIR_SELECTS) pick(s.name, s.options().map(([text, v]) => [text, String(v)]), String(DEFAULT_CHAIR[s.key]), (v) => cb.onChair?.(s.key, Number(v)));
      } else if (kind === "vehicle") {
        pick("Crumple zone", VEHICLE_FRONTS.map((t) => [`${t} mm sheet`, String(t)]), String(DEFAULT_VEHICLE_FRONT), (v) => cb.onFront?.(Number(v)));
        pick("Cabin", VEHICLE_CABINS.map((t) => [`${t} mm sheet`, String(t)]), String(DEFAULT_VEHICLE_CABIN), (v) => cb.onCabin?.(Number(v)));
        pick("Speed", VEHICLE_SPEEDS.map((v) => [`${v} km/h`, String(v)]), String(DEFAULT_VEHICLE_SPEED), (v) => cb.onSpeed?.(Number(v)));
      } else {
        pick("Liner", HELMET_LINERS.map((n) => [n, n]), DEFAULT_HELMET_LINER, (v) => cb.onLiner?.(v));
        pick("Liner thickness", HELMET_THICKNESSES.map(({ t, label }) => [label, String(t)]), String(DEFAULT_HELMET_THICKNESS), (v) => cb.onThickness?.(Number(v)));
        pick("Drop height", HELMET_HEIGHTS.map((v) => [`${v} m`, String(v)]), String(DEFAULT_HELMET_HEIGHT), (v) => cb.onHeight?.(Number(v)));
      }
    }

    if (kind === "drop") {
      const hLabel = label("Drop height");
      const h = selectbox();
      for (const v of DROP_HEIGHTS) h.add(option(`${v} m`, String(v)));
      h.value = String(DEFAULT_DROP_HEIGHT);
      h.addEventListener("change", () => cb.onHeight?.(Number(h.value)));
      hLabel.append(h);
      el.append(hLabel);
      const mLabel = label("Weight");
      const m = selectbox();
      for (const v of DROP_MASSES) m.add(option(`${v} kg`, String(v)));
      m.value = String(DEFAULT_DROP_MASS);
      m.addEventListener("change", () => cb.onMass?.(Number(m.value)));
      mLabel.append(m);
      el.append(mLabel);
    }

    if (kind === "container") {
      const cLabel = label("Contents");
      const c = selectbox();
      for (const o of CONTAINER_CONTENTS) c.add(option(o.label, o.id));
      c.value = DEFAULT_CONTAINER_CONTENTS;
      c.addEventListener("change", () => cb.onContents?.(c.value));
      cLabel.append(c);
      el.append(cLabel);
    }

    let testSelect: HTMLSelectElement | null = null;
    if (kind === "hardness") {
      const tLabel = label("Test");
      testSelect = selectbox();
      HARDNESS_TESTS.forEach((t, i) => testSelect!.add(option(t.label, String(i))));
      testSelect.value = String(DEFAULT_HARDNESS_TEST);
      tLabel.append(testSelect);
      el.append(tLabel);
    }

    if (kind === "layup") this.buildLayupControls(el, cb);
    if (kind === "smart") this.buildSmartControls(el, cb);

    const sizeLabel = label("Size");
    const size = selectbox();
    const list = SIZES[kind];
    list.forEach(([text], i) => size.add(option(text, String(i))));
    size.value = String(defaultSize);
    size.addEventListener("change", () => cb.onSize(Number(size.value)));
    sizeLabel.append(size);
    if (kind !== "smart" && kind !== "bend" && kind !== "mechanism" && kind !== "bridge" && kind !== "helmet" && kind !== "vehicle" && kind !== "furniture") el.append(sizeLabel);

    if (kind === "bridge") {
      const dLabel = label("Design");
      const design = selectbox();
      BRIDGE_CHOICES.forEach((text, i) => design.add(option(text, String(i))));
      design.addEventListener("change", () => cb.onDesign?.(Number(design.value)));
      dLabel.append(design);
      el.append(dLabel);
      const build = document.createElement("button");
      build.type = "button";
      build.textContent = "Build your own";
      build.addEventListener("click", () => cb.onBuild?.(() => { design.value = String(BUILT_DESIGN); }));
      const row = document.createElement("div");
      row.className = "buttons";
      row.append(build);
      el.append(row);
      const lLabel = label("Load");
      const l = selectbox();
      for (const v of BRIDGE_LOADS) l.add(option(`${v} kg`, String(v)));
      l.add(option(RISING_LABEL, String(RISING_LOAD)));
      l.value = String(DEFAULT_BRIDGE_LOAD);
      l.addEventListener("change", () => cb.onLoad?.(Number(l.value)));
      lLabel.append(l);
      el.append(lLabel);
    }

    if (kind === "mechanism") {
      const mLabel = label("Mechanism");
      const mech = selectbox();
      MECHANISM_CHOICES.forEach((text, i) => mech.add(option(text, String(i))));
      mech.addEventListener("change", () => cb.onMechanism?.(Number(mech.value)));
      mLabel.append(mech);
      el.append(mLabel);
      const lLabel = label("Load");
      const l = selectbox();
      for (const v of MECHANISM_LOADS) l.add(option(`${v} kg`, String(v)));
      l.value = String(DEFAULT_MECHANISM_LOAD);
      l.addEventListener("change", () => cb.onLoad?.(Number(l.value)));
      lLabel.append(l);
      el.append(lLabel);
    }

    if (kind === "bend") {
      const secLabel = label("Section");
      const sec = selectbox();
      BEAM_CHOICES.forEach((text, i) => sec.add(option(text, String(i))));
      sec.addEventListener("change", () => cb.onSection?.(Number(sec.value)));
      secLabel.append(sec);
      el.append(secLabel);
      const wLabel = label("Working load");
      const w = selectbox();
      for (const v of WORKING_LOADS) w.add(option(`${v.toLocaleString()} N`, String(v)));
      w.value = String(DEFAULT_WORKING_LOAD);
      w.addEventListener("change", () => cb.onWorkingLoad?.(Number(w.value)));
      wLabel.append(w);
      el.append(wLabel);
    }

    if (kind === "projectile") {
      const bLabel = label("Ball");
      const b = selectbox();
      PROJECTILE_BALLS.forEach((o, i) => b.add(option(o.label, String(i))));
      b.value = String(DEFAULT_PROJECTILE_BALL);
      b.addEventListener("change", () => cb.onBall?.(Number(b.value)));
      bLabel.append(b);
      el.append(bLabel);
      const sLabel = label("Speed");
      const sp = selectbox();
      for (const v of PROJECTILE_SPEEDS) sp.add(option(`${v} m/s`, String(v)));
      sp.value = String(DEFAULT_PROJECTILE_SPEED);
      sp.addEventListener("change", () => cb.onSpeed?.(Number(sp.value)));
      sLabel.append(sp);
      el.append(sLabel);
    }
    // The scratch block has one size; the size select is the indenter's.
    testSelect?.addEventListener("change", () => {
      const scratch = HARDNESS_TESTS[Number(testSelect!.value)]!.load !== null;
      sizeLabel.hidden = scratch;
      stepsLabel.hidden = scratch; // the scratch is a rule, one frame a step
      cb.onHardnessTest?.(Number(testSelect!.value));
    });

    if (kind === "furnace" && cb.onFurnaceT) {
      const tempLabel = label("Furnace temperature");
      const temp = selectbox();
      for (const t of FURNACE_TEMPS) temp.add(option(`${t} C`, String(t)));
      temp.value = String(this.furnaceT);
      temp.addEventListener("change", () => cb.onFurnaceT!(Number(temp.value)));
      tempLabel.append(temp);
      el.append(tempLabel);
    }

    if (kind === "hotplate" && cb.onPlateT) {
      const plateLabel = label("Plate temperature");
      const plate = selectbox();
      for (const t of HOTPLATE_TEMPS) plate.add(option(`${t} C`, String(t)));
      plate.value = String(DEFAULT_HOTPLATE_T);
      plate.addEventListener("change", () => cb.onPlateT!(Number(plate.value)));
      plateLabel.append(plate);
      el.append(plateLabel);
    }

    const stepsLabel = label("Steps per frame");
    // Solverless rigs step once per frame.
    const stepsHidden = kind === "container" || kind === "smart" || kind === "mechanism";
    const steps = document.createElement("input");
    steps.type = "range";
    steps.min = "1";
    steps.max = "512";
    steps.value = "120";
    const stepsOut = document.createElement("output");
    stepsOut.value = steps.value;
    steps.addEventListener("input", () => {
      stepsOut.value = steps.value;
      cb.onSteps(Number(steps.value));
    });
    stepsLabel.append(steps, stepsOut);
    if (!stepsHidden) el.append(stepsLabel);

    const exagLabel = label("Movement exaggeration");
    this.exagLabel = exagLabel;
    const exag = selectbox();
    for (const v of EXAGERATIONS) exag.add(option(String(v), String(v)));
    exag.value = "1";
    exag.addEventListener("change", () => cb.onExaggeration(Number(exag.value)));
    exagLabel.append(exag);
    // The scale has no moving parts worth exaggerating; the heat rigs have
    // no meaningful exaggeration either, except expansion (bar growth).
    // The container pours at real time, so it has no exaggeration control.
    // The smart rigs have moving parts only on the piezo press.
    const heatKinds = ["furnace", "hotplate", "multimeter"];
    const exagAllowed = kind !== "scale" && kind !== "container" && kind !== "mechanism" && (!heatKinds.includes(kind) || kind === "expansion")
      && (kind !== "smart" || this.behaviour === "piezo");
    el.append(exagLabel);
    exagLabel.style.display = exagAllowed ? "" : "none";

    // Stress colours, off by default. Only the mechanical rigs colour by
    // load; the heat and smart rigs use their own colours.
    if (!heatKinds.includes(kind) && kind !== "expansion" && kind !== "smart" && kind !== "scale" && kind !== "container" && kind !== "mechanism") {
      const stressLabel = label("Show stress");
      const stress = document.createElement("input");
      stress.type = "checkbox";
      stress.checked = initial.showStress ?? false;
      stress.addEventListener("change", () => cb.onShowStress?.(stress.checked));
      stressLabel.append(stress);
      el.append(stressLabel);
    }

    if (kind === "helmet" || kind === "vehicle") {
      const cutLabel = label("Cut in half");
      const cut = document.createElement("input");
      cut.type = "checkbox";
      cut.checked = initial.cut ?? false;
      cut.addEventListener("change", () => cb.onCut?.(cut.checked));
      cutLabel.append(cut);
      el.append(cutLabel);
    }

    const buttons = document.createElement("div");
    buttons.className = "buttons";
    this.runButton = button("Run", () => cb.onStart());
    buttons.append(this.runButton, button("Reset", () => cb.onReset()));
    el.append(buttons);

    this.canvas = document.createElement("canvas");
    this.canvas.width = 320;
    this.canvas.height = 150;
    this.canvas.className = "graph";
    this.graph = this.canvas.getContext("2d")!;
    // The scale and multimeter show no graph.
    if (kind !== "scale" && kind !== "multimeter") el.append(this.canvas);

    this.statsEl = document.createElement("dl");
    this.statsEl.className = "stats";
    el.append(this.statsEl);

    this.element = el;
  }

  /** Set the graph axes, overriding the kind default (smart per behaviour). */
  setGraphUnits(units: { x: string; y: string } | null) {
    this.graphUnits = units;
  }

  private buildLayupControls(el: HTMLElement, cb: PanelCallbacks) {
    const fibreLabel = label("Fibre");
    const fibre = selectbox();
    for (const f of LAYUP_FIBRES) fibre.add(option(f.label, String(f.id)));
    fibre.value = String(this.fibreId);
    fibre.addEventListener("change", () => { this.fibreId = Number(fibre.value); cb.onFibre?.(this.fibreId); });
    fibreLabel.append(fibre);
    el.append(fibreLabel);
    const layupLabel = label("Lay-up");
    const layup = selectbox();
    for (const l of LAYUP_CHOICES) layup.add(option(l, l));
    layup.value = this.layup;
    layup.addEventListener("change", () => { this.layup = layup.value as Layup; cb.onLayup?.(this.layup); });
    layupLabel.append(layup);
    el.append(layupLabel);
  }

  private buildSmartControls(el: HTMLElement, cb: PanelCallbacks) {
    const behaviourLabel = label("Behaviour");
    const behaviour = selectbox();
    for (const b of SMART_BEHAVIOURS) behaviour.add(option(b.label, b.id));
    behaviour.value = this.behaviour;
    behaviour.addEventListener("change", () => {
      this.behaviour = behaviour.value as Behaviour;
      this.smartMaterial = smartMaterials(this.behaviour)[0]!;
      this.smartChoice = smartDefaultChoice(this.behaviour);
      cb.onBehaviour?.(this.behaviour);
      this.renderSmartSection(cb);
      if (this.exagLabel) this.exagLabel.style.display = this.behaviour === "piezo" ? "" : "none";
    });
    behaviourLabel.append(behaviour);
    el.append(behaviourLabel);
    this.smartSection = document.createElement("div");
    el.append(this.smartSection);
    this.renderSmartSection(cb);
  }

  private renderSmartSection(cb: PanelCallbacks) {
    const el = this.smartSection;
    if (!el) return;
    el.replaceChildren();
    const matLabel = label("Material");
    const mat = selectbox();
    for (const m of smartMaterials(this.behaviour)) mat.add(option(m, m));
    mat.value = this.smartMaterial;
    mat.addEventListener("change", () => { this.smartMaterial = mat.value; cb.onSmartMaterial?.(mat.value); });
    matLabel.append(mat);
    el.append(matLabel);
    const choiceLabel = label("Choice");
    const choice = selectbox();
    smartChoices(this.behaviour).forEach((c, i) => choice.add(option(c, String(i))));
    choice.value = String(this.smartChoice);
    choice.addEventListener("change", () => { this.smartChoice = Number(choice.value); cb.onSmartChoice?.(this.smartChoice); });
    choiceLabel.append(choice);
    el.append(choiceLabel);
  }

  /** Toggle run/pause label. */
  setRunning(running: boolean) {
    this.runButton.textContent = running ? "Pause" : "Run";
  }

  /** Canvas drawing; uses the pure graph scaling from graph.ts. */
  drawGraph(samples: Sample[]) {
    const g = this.graph;
    const W = this.canvas.width, H = this.canvas.height;
    g.clearRect(0, 0, W, H);
    if (!samples.length) return;
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue("--ink").trim() || "#1d1f22";
    const muted = css.getPropertyValue("--ink-dim").trim() || "#5b6067";
    const w = graphWindow(samples);
    const pad = 30;
    g.strokeStyle = muted;
    g.fillStyle = muted;
    g.font = "10px system-ui";
    g.beginPath();
    g.moveTo(pad, 6);
    g.lineTo(pad, H - pad + 8);
    g.moveTo(pad - 4, H - pad);
    g.lineTo(W - 8, H - pad);
    g.stroke();
    const units = this.graphUnits ?? SAMPLE_UNITS[this.kind];
    g.fillText(`${fmt(w.maxStress)} ${units.y}`, 2, 12);
    const xLabel = units.x === "strain" ? `strain ${fmt(w.maxStrain * 100)}%` : `${fmt(w.maxStrain)} ${units.x}`;
    g.fillText(xLabel, W - 96, H - 6);
    g.strokeStyle = ink;
    g.lineWidth = 1.5;
    g.beginPath();
    samples.forEach((s, i) => {
      const [x, y] = graphPoint(s, w, W, H, pad);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.stroke();
  }

  setStats(rows: [string, string][]) {
    this.statsEl.replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v;
      return [dt, dd];
    }));
  }

  hide() {
    this.element.remove();
  }
}

function label(text: string) {
  const l = document.createElement("label");
  l.textContent = text;
  return l;
}
function selectbox() {
  const s = document.createElement("select");
  return s;
}
function option(text: string, value: string) {
  return new Option(text, value);
}
function button(text: string, onClick: () => void) {
  const b = document.createElement("button");
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}
function fmt(v: number) {
  return Number(v.toPrecision(2)).toLocaleString();
}

// Re-export for the bench: the default materials per kind.
export function defaultMaterialId(kind: BenchKind): number {
  if (kind === "scale") return materialByName("aluminium").id;
  if (kind === "furnace" || kind === "expansion") return materialByName("aluminium").id;
  if (kind === "hotplate" || kind === "multimeter") return materialByName("copper").id;
  if (kind === "drop") return materialByName("glass").id;
  if (kind === "projectile") return materialByName("aluminium").id;
  if (kind === "helmet") return materialByName("ABS").id;
  if (kind === "furniture") return materialByName("oak").id;
  return materialByName(kind === "press" ? "modelling clay" : "mild steel").id;
}

const TITLES: Record<BenchKind, string> = {
  tensile: "Tensile test",
  press: "Press test",
  impact: "Impact test",
  hardness: "Hardness test",
  scale: "Scale",
  furnace: "Furnace",
  expansion: "Thermal expansion",
  hotplate: "Hot plate",
  multimeter: "Multimeter",
  testbed: "Foundation test bed",
  drop: "Drop tower",
  projectile: "Projectile",
  bend: "Bending test",
  mechanism: "Mechanisms",
  bridge: "Bridge",
  helmet: "Helmet drop",
  vehicle: "Crash test",
  furniture: "Chair test",
  container: "Container",
  layup: "Lay-up test",
  smart: "Smart materials",
};
