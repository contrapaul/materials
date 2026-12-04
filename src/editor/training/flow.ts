import type { Editor } from "../types";
import type { Facility, Station, VoiceLine } from "../../core/types";
import { goalText } from "../../training/engine";

// The Sequence view (P10, flow role): the room's training as one readable
// flow. Pure parts (sequenceOf, opensFor, unusedLines, stationWarnings) are
// exported and tested headless; createFlowView draws the panel.

export interface Sequence {
  /** Checklist item ids, requirements first (file order among equals). */
  order: string[];
  /** Item ids in a requires cycle (left out of order). */
  loops: string[];
  /** Ids named in a requires list that do not exist. */
  missing: string[];
}

/** Topological order of the checklist, by requires. Missing requires are
 *  reported, not blocking; looped items are reported, not ordered. */
export function sequenceOf(f: Facility): Sequence {
  const items = f.checklist ?? [];
  const ids = new Set(items.map((i) => i.id));
  const missing = [...new Set(items.flatMap((i) => (i.requires ?? []).filter((r) => !ids.has(r))))];
  const remaining = new Map(items.map((i) => [i.id, i]));
  const order: string[] = [];
  while (remaining.size) {
    const emittable = [...remaining.values()].filter((i) =>
      (i.requires ?? []).filter((r) => ids.has(r)).every((r) => !remaining.has(r)));
    if (!emittable.length) break; // a cycle is left
    for (const i of emittable) { order.push(i.id); remaining.delete(i.id); }
  }
  return { order, loops: [...remaining.keys()], missing };
}

/** What finishing the item opens: doors, benches, later items and jobs
 *  whose requires this item completes (all their requires done at that
 *  point, and this item among them). */
export function opensFor(f: Facility, itemId: string): { doors: string[]; benches: string[]; items: string[]; jobs: string[] } {
  const items = new Map((f.checklist ?? []).map((i) => [i.id, i]));
  const done = new Set<string>();
  const add = (id: string) => {
    if (done.has(id)) return;
    done.add(id);
    for (const r of items.get(id)?.requires ?? []) add(r);
  };
  add(itemId);
  const opened = (requires: string[] | undefined) =>
    !!requires && requires.includes(itemId) && requires.every((r) => done.has(r));
  return {
    doors: (f.doors ?? []).filter((d) => opened(d.requires)).map((d) => d.id),
    benches: f.benches.filter((b) => opened(b.requires)).map((b) => b.id),
    items: (f.checklist ?? []).filter((i) => i.id !== itemId && opened(i.requires)).map((i) => i.id),
    jobs: (f.jobs ?? []).filter((j) => opened(j.requires)).map((j) => j.id),
  };
}

/** Jobs whose requires are all done once `itemId` is finished. */
export function jobsOfferedAt(f: Facility, itemId: string): string[] {
  const items = new Map((f.checklist ?? []).map((i) => [i.id, i]));
  const done = new Set<string>();
  const add = (id: string) => {
    if (done.has(id)) return;
    done.add(id);
    for (const r of items.get(id)?.requires ?? []) add(r);
  };
  add(itemId);
  return (f.jobs ?? []).filter((j) => (j.requires ?? []).every((r) => done.has(r))).map((j) => j.id);
}

/** Line ids used nowhere (induction, a station, an item's done line, a
 *  job's pass/fail lines). */
export function unusedLines(f: Facility): string[] {
  const used = new Set<string>();
  for (const id of f.induction ?? []) used.add(id);
  for (const i of f.checklist ?? []) { if (i.doneLine) used.add(i.doneLine); }
  for (const s of f.stations ?? []) { if (s.startLine) used.add(s.startLine); if (s.passLine) used.add(s.passLine); }
  for (const j of f.jobs ?? []) { if (j.passLine) used.add(j.passLine); if (j.failLine) used.add(j.failLine); }
  return (f.lines ?? []).map((l) => l.id).filter((id) => !used.has(id));
}

/** Warnings about a station: a missing bench, or a bench locked by an
 *  item later than the item the station belongs to (in sequence order). */
export function stationWarnings(f: Facility, station: Station): string[] {
  const out: string[] = [];
  const bench = f.benches.find((b) => b.id === station.bench);
  if (!bench) {
    out.push(`Bench "${station.bench}" is missing.`);
    return out;
  }
  const owner = (f.checklist ?? []).find((i) => i.stations.includes(station.id));
  if (!owner) return out;
  const order = sequenceOf(f).order;
  const at = order.indexOf(owner.id);
  if (at < 0) return out; // owner not in the sequence; nothing to compare
  for (const r of bench.requires ?? []) {
    const later = order.indexOf(r);
    if (later > at && later >= 0) out.push(`Bench needs item "${r}", which comes after "${owner.id}".`);
  }
  return out;
}

export interface FlowView {
  readonly open: boolean;
  toggle(): void;
}

const INK = "#e8ecf1";

export function createFlowView(editor: Editor, parent: HTMLElement): FlowView {
  const panel = document.createElement("div");
  panel.className = "ed-flow";
  panel.hidden = true;
  Object.assign(panel.style, {
    position: "fixed", inset: "48px max(8px, calc(50% - 320px)) 24px", overflow: "auto", background: "#1d2229",
    color: INK, padding: "12px 16px", zIndex: "20", borderRadius: "8px", boxShadow: "0 8px 40px rgba(0,0,0,0.5)",
  });
  parent.append(panel);

  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !panel.hidden) { panel.hidden = true; draw(); } };
  document.addEventListener("keydown", onKey);

  /** A clickable entry: selects it in the editor and closes the view. */
  const entry = (kind: "item" | "station" | "job" | "line" | "bench" | "door", id: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ed-flow-entry";
    b.style.cssText = "background:none;border:none;color:inherit;text-align:left;cursor:pointer;padding:0;font:inherit;";
    b.addEventListener("click", () => { editor.select([{ kind, id }]); panel.hidden = true; });
    return b;
  };

  const h2 = (text: string) => {
    const h = document.createElement("h2");
    h.textContent = text;
    h.style.cssText = "font-size:15px;margin:18px 0 6px;border-bottom:1px solid #333c47;padding-bottom:3px;color:#9fc3e8;";
    return h;
  };
  const p = (text: string, dim = false) => {
    const el = document.createElement("p");
    el.textContent = text;
    el.style.cssText = `font-size:12px;margin:4px 0;line-height:1.45;${dim ? "color:#8b95a3;" : ""}`;
    return el;
  };

  function lineText(l: VoiceLine | undefined): HTMLElement | null {
    if (!l) return null;
    const el = document.createElement("p");
    el.style.cssText = "font-size:12px;margin:3px 0;line-height:1.4;";
    const speaker = document.createElement("strong");
    speaker.textContent = l.speaker ?? l.id;
    el.append(speaker, ": " + l.text);
    return el;
  }

  function draw() {
    if (panel.hidden) return;
    panel.replaceChildren();
    const f = editor.facility;

    const top = document.createElement("div");
    Object.assign(top.style, { display: "flex", justifyContent: "space-between", alignItems: "center" });
    const title = document.createElement("strong");
    title.textContent = "Sequence";
    const closeBtn = document.createElement("button");
    closeBtn.textContent = "Close";
    closeBtn.addEventListener("click", () => { panel.hidden = true; });
    top.append(title, closeBtn);
    panel.append(top);

    const seq = sequenceOf(f);
    if (seq.missing.length) panel.append(p(`Missing items: ${seq.missing.join(", ")}`, true));
    if (seq.loops.length) panel.append(p(`Items in a loop: ${seq.loops.join(", ")}`, true));

    // Induction
    panel.append(h2("Induction"));
    if (!(f.induction ?? []).length) panel.append(p("No induction lines.", true));
    for (const id of f.induction ?? []) {
      const line = f.lines?.find((l) => l.id === id);
      const wrap = document.createElement("div");
      wrap.style.cssText = "cursor:pointer;border-radius:4px;padding:2px 4px;";
      wrap.addEventListener("click", () => { editor.select([{ kind: "line", id }]); panel.hidden = true; });
      wrap.append(lineText(line) ?? p(`line ${id} (missing)`, true));
      panel.append(wrap);
    }

    // Items
    for (const id of seq.order) {
      const item = f.checklist?.find((i) => i.id === id);
      if (!item) continue;
      panel.append(h2("Item"));
      const wrap = document.createElement("div");
      wrap.style.cssText = "border:1px solid #333c47;border-radius:6px;padding:8px;margin-bottom:10px;background:#222831;";
      const head = document.createElement("div");
      Object.assign(head.style, { display: "flex", gap: "8px", alignItems: "baseline", justifyContent: "space-between" });
      const titleBtn = entry("item", item.id);
      titleBtn.style.cssText += "font-size:14px;font-weight:700;";
      titleBtn.textContent = item.title;
      const playBtn = document.createElement("button");
      playBtn.textContent = "Play from here";
      playBtn.style.cssText = "cursor:pointer;";
      playBtn.addEventListener("click", () => { void editor.play?.(item.id); });
      head.append(titleBtn, playBtn);
      wrap.append(head);

      if (!item.stations.length) wrap.append(p("No stations.", true));
      for (const sid of item.stations) {
        const station = f.stations?.find((s) => s.id === sid);
        const st = entry("station", sid);
        st.style.cssText += "font-size:12px;font-weight:600;color:#c9d6e6;";
        st.textContent = station ? `${sid} (${station.bench})` : `${sid} (missing station)`;
        wrap.append(st);
        if (station) {
          const benchKind = f.benches.find((b) => b.id === station.bench)?.kind;
          wrap.append(p(station.task, true));
          wrap.append(p(goalText(station, benchKind), true));
          const start = lineText(f.lines?.find((l) => l.id === station.startLine));
          const pass = lineText(f.lines?.find((l) => l.id === station.passLine));
          if (start) { const s = document.createElement("p"); s.textContent = "start:"; s.style.cssText = "font-size:10px;color:#8b95a3;margin:4px 0 0;"; wrap.append(s, start); }
          if (pass) { const s = document.createElement("p"); s.textContent = "pass:"; s.style.cssText = "font-size:10px;color:#8b95a3;margin:2px 0 0;"; wrap.append(s, pass); }
          for (const w of stationWarnings(f, station)) wrap.append(p("! " + w, true));
        } else {
          wrap.append(p("! Station is missing.", true));
        }
      }

      // What finishing it opens
      const opens = opensFor(f, item.id);
      const offered = jobsOfferedAt(f, item.id);
      const opensLines: string[] = [];
      if (opens.doors.length) opensLines.push(`opens door: ${opens.doors.join(", ")}`);
      if (opens.benches.length) opensLines.push(`unlocks bench: ${opens.benches.join(", ")}`);
      if (opens.items.length) opensLines.push(`enables item: ${opens.items.join(", ")}`);
      if (opens.jobs.length) opensLines.push(`offers job: ${opens.jobs.join(", ")}`);
      wrap.append(p(opensLines.length ? opensLines.join("; ") : "opens nothing", true));
      if (offered.length) wrap.append(p(`Jobs offered: ${offered.join(", ")}`, true));
      panel.append(wrap);
    }

    // Looped and missing items still show (the warnings above name them)
    for (const id of seq.loops) {
      const item = f.checklist?.find((i) => i.id === id);
      if (item) panel.append(p(`Item "${id}" is in a loop and is not in the sequence.`, true));
    }

    // Unused lines
    const unused = unusedLines(f);
    if (unused.length) {
      panel.append(h2("Unused lines"));
      panel.append(p(unused.join(", "), true));
    }
  }

  editor.on("change", () => { if (!panel.hidden) draw(); });

  return {
    get open() { return !panel.hidden; },
    toggle() {
      if (panel.hidden) { panel.hidden = false; draw(); } else { panel.hidden = true; }
    },
  };
}
