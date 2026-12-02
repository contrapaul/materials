import { materialId } from "../voxel/materials";
import type { Facility } from "../core/types";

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
  const within = (p: Vec3) =>
    p[0] >= min[0] && p[0] <= max[0] && p[1] >= min[1] && p[1] <= max[1] && p[2] >= min[2] && p[2] <= max[2];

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

  return problems;
}
