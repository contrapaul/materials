import { MEASURES } from "../training/measures";
import type { NotebookEntry } from "../training/notebook";
import { graphPoint, graphWindow, type GraphSample } from "../bench/graph";

// One entry's detail: options, measures, a small SVG graph of its samples.

const WIDTH = 320;
const HEIGHT = 160;
const PAD = 28;

export function renderDetail(entry: NotebookEntry): HTMLElement {
  const box = document.createElement("div");
  box.className = "nb-detail";

  const head = document.createElement("div");
  head.className = "nb-detail-head";
  head.textContent = `${entry.subject} · ${entry.kind}`;
  box.append(head);

  const opts = Object.entries(entry.options);
  if (opts.length) {
    const list = document.createElement("div");
    list.className = "nb-opts";
    for (const [k, v] of opts) {
      const row = document.createElement("div");
      row.className = "nb-opts-row";
      const kEl = document.createElement("span");
      kEl.className = "nb-opts-k";
      kEl.textContent = k;
      const vEl = document.createElement("span");
      vEl.textContent = v;
      row.append(kEl, vEl);
      list.append(row);
    }
    box.append(label("Options"));
    box.append(list);
  }

  const defs = MEASURES[entry.kind] ?? [];
  const mList = document.createElement("div");
  mList.className = "nb-measures";
  for (const d of defs) {
    const v = entry.measures[d.id];
    if (v === undefined) continue;
    const row = document.createElement("div");
    row.className = "nb-measure-row";
    const k = document.createElement("span");
    k.className = "nb-measure-k";
    k.textContent = d.label;
    const vEl = document.createElement("span");
    vEl.textContent = `${v}${d.unit ? " " + d.unit : ""}`;
    row.append(k, vEl);
    mList.append(row);
  }
  if (mList.children.length) { box.append(label("Measures")); box.append(mList); }

  if (entry.samples.length > 1) {
    box.append(label("Samples"));
    box.append(svg(entry.samples, entry.units));
  }
  return box;
}

function label(text: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "nb-section-label";
  el.textContent = text;
  return el;
}

/** A small SVG graph (reuses graphWindow/graphPoint from the bench). */
function svg(samples: GraphSample[], units: { x: string; y: string }): SVGSVGElement {
  const w = graphWindow(samples);
  const ns = "http://www.w3.org/2000/svg";
  const el = document.createElementNS(ns, "svg");
  el.setAttribute("viewBox", `0 0 ${WIDTH} ${HEIGHT}`);
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "Samples");
  el.setAttribute("class", "nb-graph");
  const path = samples
    .map((s) => {
      const [x, y] = graphPoint(s, w, WIDTH, HEIGHT, PAD);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const poly = document.createElementNS(ns, "polyline");
  poly.setAttribute("points", path);
  poly.setAttribute("class", "nb-graph-line");
  el.append(poly);

  const xLabel = document.createElementNS(ns, "text");
  xLabel.setAttribute("x", String(WIDTH - PAD));
  xLabel.setAttribute("y", String(HEIGHT - 4));
  xLabel.setAttribute("text-anchor", "end");
  xLabel.setAttribute("class", "nb-graph-label");
  xLabel.textContent = units.x || "x";
  const yLabel = document.createElementNS(ns, "text");
  yLabel.setAttribute("x", "4");
  yLabel.setAttribute("y", "12");
  yLabel.setAttribute("class", "nb-graph-label");
  yLabel.textContent = units.y || "y";
  el.append(xLabel, yLabel);
  return el;
}
