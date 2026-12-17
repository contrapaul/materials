import { materialId } from "../voxel/materials";
import type { Facility } from "../core/types";
import { selectionDef } from "../training/selection";
import { MEASURES } from "../training/measures";
import { MODEL_FORMATS, modelFormat } from "../model/index";

// Pure validator: no three.js, no physics. Returns plain problems.
// Bounds and solid-prim checks treat boxes as axis aligned (prims keep rot
// for drawing only; a rotated box overlaps its axis-aligned footprint).

type Vec3 = [number, number, number];

function insideBox(p: Vec3, pos: Vec3, size: Vec3) {
  return (
    Math.abs(p[0] - pos[0]) <= size[0] / 2 &&
    Math.abs(p[1] - pos[1]) <= size[1] / 2 &&
    Math.abs(p[2] - pos[2]) <= size[2] / 2
  );
}

/** A shell box above head height that spans the room both ways: a ceiling
 *  or a roof. A new room is just a floor and has none. */
export function hasCeiling(shell: Facility["shell"]): boolean {
  return shell.some((b) => b.pos[1] - b.size[1] / 2 >= 0.5 && b.size[0] > 1 && b.size[2] > 1);
}

export function validateFacility(f: Facility): string[] {
  const problems: string[] = [];

  const ids = new Set<string>();
  const checkId = (id: string, what: string) => {
    if (ids.has(id)) problems.push(`duplicate id ${id} (${what})`);
    ids.add(id);
  };
  for (const b of f.shell) checkId(b.id, "shell");
  for (const p of f.prims ?? []) checkId(p.id, "prim");
  for (const l of f.lights ?? []) checkId(l.id, "light");
  for (const b of f.benches) checkId(b.id, "bench");
  for (const d of f.doors ?? []) checkId(d.id, "door");
  for (const m of f.models ?? []) {
    checkId(m.id, "model");
    if (!modelFormat(m.file)) problems.push(`model ${m.id}: ${m.file} is not one of ${MODEL_FORMATS.join(", ")}`);
    if (m.scale !== undefined && !(m.scale > 0)) problems.push(`model ${m.id}: scale must be positive`);
  }

  for (const b of f.shell) {
    try { materialId(b.material); } catch { problems.push(`shell ${b.id}: unknown voxel material ${b.material}`); }
  }
  const v = f.voxels;
  if (v) {
    if (!(v.size > 0)) problems.push("voxel layer: size must be positive");
    for (const fill of v.fills) {
      try { materialId(fill.material); } catch { problems.push(`voxel fill: unknown material ${fill.material}`); }
    }
  }

  // Shell bounds (axis aligned).
  let min: Vec3 = [Infinity, Infinity, Infinity];
  let max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const b of f.shell) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], b.pos[i] - b.size[i] / 2);
      max[i] = Math.max(max[i], b.pos[i] + b.size[i] / 2);
    }
  }
  // A room built from models alone has no shell to check against. A room
  // with no ceiling (a new one is just a floor) has no top either.
  const open = !hasCeiling(f.shell);
  const within = (p: Vec3) => f.shell.length === 0 ||
    p[0] >= min[0] && p[0] <= max[0] && p[1] >= min[1] && (open || p[1] <= max[1]) && p[2] >= min[2] && p[2] <= max[2];

  for (const b of f.benches) {
    if (!within(b.pos)) problems.push(`bench ${b.id}: position outside shell bounds`);
  }
  const s = f.playerStart.pos;
  if (!within(s)) problems.push("player start outside shell bounds");

  // Player start inside a solid box (shell) or a solid prim. The shell floor
  // and walls are the room itself, so shell boxes are excluded from this
  // check; the start is expected to sit on the floor.
  for (const p of f.prims ?? []) {
    if (p.behaviour !== "solid") continue;
    if (insideBox(s, p.pos, p.size)) problems.push(`player start inside solid prim ${p.id}`);
  }
  // Locked doors are solid boxes too.
  for (const d of f.doors ?? []) {
    if (d.requires.length > 0 && insideBox(s, d.pos, d.size)) problems.push(`player start inside door ${d.id}`);
  }

  problems.push(...validateTraining(f));
  return problems;
}

/** P7: every id the checklist, stations, jobs and lines name exists, and
 *  every measure is one its bench kind records. */
export function validateTraining(f: Facility): string[] {
  const problems: string[] = [];
  const items = new Set((f.checklist ?? []).map((i) => i.id));
  const stations = new Map((f.stations ?? []).map((s) => [s.id, s]));
  const lines = new Set((f.lines ?? []).map((l) => l.id));
  const benches = new Map(f.benches.map((b) => [b.id, b]));
  const needItems = (ids: string[] | undefined, where: string) => {
    for (const id of ids ?? []) if (!items.has(id)) problems.push(`${where}: unknown checklist item ${id}`);
  };
  const needLine = (id: string | undefined, where: string) => {
    if (id && !lines.has(id)) problems.push(`${where}: unknown line ${id}`);
  };
  const ids = new Set<string>();
  for (const x of [...(f.checklist ?? []), ...(f.stations ?? []), ...(f.jobs ?? []), ...(f.lines ?? [])]) {
    if (ids.has(x.id)) problems.push(`duplicate training id ${x.id}`);
    ids.add(x.id);
  }
  for (const i of f.checklist ?? []) {
    needItems(i.requires, `item ${i.id}`);
    needLine(i.doneLine, `item ${i.id}`);
    for (const sid of i.stations) if (!stations.has(sid)) problems.push(`item ${i.id}: unknown station ${sid}`);
  }
  for (const s of f.stations ?? []) {
    const b = benches.get(s.bench);
    if (!b) { problems.push(`station ${s.id}: unknown bench ${s.bench}`); continue; }
    needLine(s.startLine, `station ${s.id}`);
    needLine(s.passLine, `station ${s.id}`);
    const p = s.pass;
    if (p.type !== "run" && !MEASURES[b.kind].some((m) => m.id === p.measure)) {
      problems.push(`station ${s.id}: the ${b.kind} bench does not measure ${p.measure}`);
    }
  }
  for (const b of f.benches) needItems(b.requires, `bench ${b.id}`);
  for (const d of f.doors ?? []) needItems(d.requires, `door ${d.id}`);
  for (const j of f.jobs ?? []) {
    needItems(j.requires, `job ${j.id}`);
    needLine(j.passLine, `job ${j.id}`);
    needLine(j.failLine, `job ${j.id}`);
    for (const n of j.needs) {
      if ("data" in n) {
        const def = selectionDef(n.data);
        if (!def) problems.push(`job ${j.id}: no selection data called ${n.data}`);
        else if ((n.op === "is") !== !!def.values) problems.push(`job ${j.id}: ${n.data} needs ${def.values ? '"is"' : '">=" or "<="'}`);
        else if (n.op === "is") {
          for (const w of Array.isArray(n.value) ? n.value : [n.value]) if (!def.values!.includes(w)) problems.push(`job ${j.id}: ${n.data} is never ${w}`);
        }
      } else if (!MEASURES[n.kind]?.some((m) => m.id === n.measure)) problems.push(`job ${j.id}: the ${n.kind} bench does not measure ${n.measure}`);
    }
  }
  for (const id of f.induction ?? []) needLine(id, "induction");

  return problems;
}
