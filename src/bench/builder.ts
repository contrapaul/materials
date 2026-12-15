// Bridge builder: the side of the bridge as a grid of joints over the deck.
// Pick a joint, then another, to add a member between them (or take it
// away if it is there). Both sides of the bridge get the same frame; the
// deck is always there. The frame must fit the budget (data/bridges.json).
// Mouse, touch and keys: arrows move the cursor, Enter or Space picks,
// Escape drops a picked joint, or closes. The rules: src/sim/bridge.ts.
import bridges from "../../data/bridges.json";
import { BUILDER, customDesign, frameVoxels, jointAt, jointGrid, toggleMember, type Member } from "../sim/bridge";
import "./builder.css";

const SVG = "http://www.w3.org/2000/svg";
const KEY = "materials.bridge.built";

function store(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/** The student's last built design, kept in the browser between visits. */
export function loadBuilt(): Member[] {
  try {
    const v = JSON.parse(store()?.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((m): m is Member => Array.isArray(m) && m.length === 4 && m.every(Number.isInteger)) : [];
  } catch { return []; }
}

export function saveBuilt(members: readonly Member[]) {
  store()?.setItem(KEY, JSON.stringify(members));
}

/** Opens the builder over the page; onDone gets the members when it closes. */
export function openBridgeBuilder(initial: readonly Member[], onDone: (members: Member[]) => void) {
  let members: Member[] = [...initial];
  let picked: [number, number] | null = null;
  const { cols, rows } = jointGrid();
  let cursor: [number, number] = [0, 0];
  let note = "";

  const root = document.createElement("div");
  root.className = "bb-root";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Bridge builder");
  const box = document.createElement("div");
  box.className = "bb-box";
  root.append(box);
  const title = document.createElement("h2");
  title.textContent = "Bridge builder";
  const help = document.createElement("p");
  help.className = "bb-help";
  help.textContent = "Pick a joint, then another, to add a member. Pick both ends of a member to take it away.";
  const svg = document.createElementNS(SVG, "svg");
  svg.classList.add("bb-grid");
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("aria-label", "Joints: arrows move, Enter adds or takes away a member");
  const meter = document.createElement("div");
  meter.className = "bb-meter";
  const bar = document.createElement("div");
  bar.className = "bb-bar";
  const fill = document.createElement("div");
  fill.className = "bb-fill";
  bar.append(fill);
  const used = document.createElement("span");
  meter.append(bar, used);
  const buttons = document.createElement("div");
  buttons.className = "bb-buttons";
  const clear = document.createElement("button");
  clear.textContent = "Clear";
  const done = document.createElement("button");
  done.textContent = "Done";
  buttons.append(clear, done);
  box.append(title, help, svg, meter, buttons);

  // Drawing space: voxels, x along the bridge and y up (flipped for SVG).
  const [x1] = jointAt(cols - 1, 0);
  const [, yTop] = jointAt(0, rows - 1);
  const pad = 6;
  svg.setAttribute("viewBox", `${-pad} ${-(yTop + pad)} ${x1 + 2 * pad} ${yTop + pad + bridges.deck + 8}`);
  const at = (c: number, r: number) => { const [x, y] = jointAt(c, r); return [x, -y] as const; };

  function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, cls?: string) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (cls) e.classList.add(cls);
    svg.append(e);
    return e;
  }

  function pick(c: number, r: number) {
    cursor = [c, r];
    note = "";
    if (!picked) picked = [c, r];
    else if (picked[0] === c && picked[1] === r) picked = null;
    else {
      const next = toggleMember(members, picked, [c, r]);
      if (next.length > members.length && frameVoxels(customDesign(next)) > BUILDER.budget) note = "Over budget: take a member away first.";
      else { members = next; picked = null; }
    }
    draw();
  }

  function draw() {
    svg.replaceChildren();
    const nx = x1 + bridges.bank + 1;
    // Banks and deck.
    el("rect", { x: -pad, y: 0.5, width: bridges.bank + pad - 0.5, height: 8 }, "bb-bank");
    el("rect", { x: nx - bridges.bank - 0.5, y: 0.5, width: bridges.bank + pad, height: 8 }, "bb-bank");
    el("rect", { x: -0.5, y: -(bridges.deck - 0.5), width: nx, height: bridges.deck }, "bb-deck");
    for (const [ca, ra, cb, rb] of members) {
      const [ax, ay] = at(ca, ra), [bx, by] = at(cb, rb);
      el("line", { x1: ax, y1: ay, x2: bx, y2: by, "stroke-width": BUILDER.thickness }, "bb-member");
    }
    let ghost: SVGLineElement | null = null;
    if (picked) {
      const [px, py] = at(...picked), [cx, cy] = at(...cursor);
      ghost = el("line", { x1: px, y1: py, x2: cx, y2: cy, "stroke-width": BUILDER.thickness / 2 }, "bb-ghost");
    }
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const [x, y] = at(c, r);
      const cls = picked && picked[0] === c && picked[1] === r ? "bb-picked" : "bb-joint";
      const dot = el("circle", { cx: x, cy: y, r: 1.6 }, cls);
      if (cursor[0] === c && cursor[1] === r && document.activeElement === svg) dot.classList.add("bb-cursor");
      // A bigger, invisible target for fingers.
      const hit = el("circle", { cx: x, cy: y, r: BUILDER.joint / 2 }, "bb-hit");
      // Picked on press: redrawing on release would swap the target under
      // a finger and lose the tap. Hover only moves the guide line.
      hit.addEventListener("pointerdown", (e) => { e.preventDefault(); pick(c, r); });
      hit.addEventListener("pointerenter", () => {
        if (!ghost) return;
        cursor = [c, r];
        ghost.setAttribute("x2", String(x));
        ghost.setAttribute("y2", String(y));
      });
    }
    const n = frameVoxels(customDesign(members));
    const share = n / BUILDER.budget;
    fill.style.width = `${Math.min(100, share * 100)}%`;
    used.textContent = note || `Material used: ${Math.round(share * 100)}% of the budget`;
    meter.classList.toggle("bb-warn", !!note);
  }

  svg.addEventListener("keydown", (e) => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const m = moves[e.key];
    if (m) {
      cursor = [Math.max(0, Math.min(cols - 1, cursor[0] + m[0])), Math.max(0, Math.min(rows - 1, cursor[1] + m[1]))];
      e.preventDefault();
      draw();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(cursor[0], cursor[1]);
    }
  });
  svg.addEventListener("focus", draw);
  svg.addEventListener("blur", draw);
  clear.addEventListener("click", () => { members = []; picked = null; note = ""; draw(); });
  function close() {
    root.remove();
    onDone(members);
  }
  done.addEventListener("click", close);
  // Keys stay in the builder: the bench and the player do not see them.
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (picked) { picked = null; draw(); } else close();
    }
    e.stopPropagation();
  });

  document.body.append(root);
  draw();
  svg.focus();
}
