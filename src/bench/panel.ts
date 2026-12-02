import { MATERIALS, materialByName } from "../sim/materials";
import { SAMPLE_UNITS, type Sample } from "../sim/experiments";
import { graphWindow, graphPoint } from "./graph";
import { SIZES, EXAGERATIONS, FURNACE_TEMPS, DEFAULT_FURNACE_T } from "./options";
import type { BenchKind } from "../core/types";
import "./bench.css";

// The bench panel: controls and readouts for the active test. DOM only; the
// bench (src/bench/index.ts) owns the experiment and calls these methods.

export interface PanelCallbacks {
  onMaterial(id: number): void;
  onSize(index: number): void;
  onSteps(n: number): void;
  onExaggeration(value: number): void;
  onFurnaceT?(value: number): void;
  onStart(): void;
  onReset(): void;
}

export class BenchPanel {
  readonly element: HTMLElement;
  private canvas: HTMLCanvasElement;
  private graph: CanvasRenderingContext2D;
  private statsEl: HTMLDListElement;
  private runButton: HTMLButtonElement;

  constructor(
    readonly kind: BenchKind,
    defaultMaterialId: number,
    defaultSize: number,
    cb: PanelCallbacks,
    private furnaceT: number = DEFAULT_FURNACE_T,
  ) {
    const el = document.createElement("div");
    el.className = "bench-panel";
    const title = document.createElement("h2");
    title.textContent = TITLES[kind];
    el.append(title);

    const matLabel = label("Material");
    const mat = selectbox();
    for (const m of MATERIALS) mat.add(option(m.name, String(m.id)));
    mat.value = String(defaultMaterialId);
    mat.addEventListener("change", () => cb.onMaterial(Number(mat.value)));
    matLabel.append(mat);
    el.append(matLabel);

    const sizeLabel = label("Size");
    const size = selectbox();
    const list = SIZES[kind];
    list.forEach(([text], i) => size.add(option(text, String(i))));
    size.value = String(defaultSize);
    size.addEventListener("change", () => cb.onSize(Number(size.value)));
    sizeLabel.append(size);
    el.append(sizeLabel);

    if (kind === "furnace" && cb.onFurnaceT) {
      const tempLabel = label("Furnace temperature");
      const temp = selectbox();
      for (const t of FURNACE_TEMPS) temp.add(option(`${t} C`, String(t)));
      temp.value = String(this.furnaceT);
      temp.addEventListener("change", () => cb.onFurnaceT!(Number(temp.value)));
      tempLabel.append(temp);
      el.append(tempLabel);
    }

    const stepsLabel = label("Steps per frame");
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
    el.append(stepsLabel);

    const exagLabel = label("Movement exaggeration");
    const exag = selectbox();
    for (const v of EXAGERATIONS) exag.add(option(String(v), String(v)));
    exag.value = "1";
    exag.addEventListener("change", () => cb.onExaggeration(Number(exag.value)));
    exagLabel.append(exag);
    // The scale has no moving parts worth exaggerating; the heat rigs have
    // no meaningful exaggeration either, except expansion (bar growth).
    const exagAllowed = kind !== "scale" && (!["furnace", "hotplate", "multimeter"].includes(kind) || kind === "expansion");
    if (exagAllowed) el.append(exagLabel);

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
    const units = SAMPLE_UNITS[this.kind];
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
  container: "Container",
};
