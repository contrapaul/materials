// Pure maths: what a drag of the transform handles writes back to the doc.
import type { Vec3 } from "../../core/types";

export interface DragResult {
  pos: Vec3;
  rotDeg: Vec3; // proxy rotation in degrees, XYZ
  scale: Vec3;
}

export const toDeg = (r: number) => (r * 180) / Math.PI;

/** The patch to write to the entry after one transform-drag. */
export function patchFor(kind: "prim" | "light" | "door" | "bench" | "start" | "model", cur: object & { pos?: Vec3; size?: Vec3; rot?: Vec3; shape?: string }, d: DragResult): object {
  switch (kind) {
    case "prim": {
      const size: Vec3 = [Math.max(0.05, d.scale[0]), Math.max(0.05, d.scale[1]), Math.max(0.05, d.scale[2])];
      const isCylinder = (cur as { shape?: string }).shape === "cylinder";
      return { pos: d.pos, rot: d.rotDeg, size: isCylinder ? [size[0], size[1], size[0]] : size };
    }
    case "light":
      return { pos: d.pos, rot: d.rotDeg };
    case "door":
      return { pos: d.pos, size: [Math.max(0.05, d.scale[0]), Math.max(0.05, d.scale[1]), Math.max(0.05, d.scale[2])] };
    case "bench":
      return { pos: d.pos, facing: (d.rotDeg[1] * Math.PI) / 180 };
    case "start":
      return { pos: [d.pos[0], (cur as { pos?: Vec3 }).pos?.[1] ?? 0, d.pos[2]], yaw: (d.rotDeg[1] * Math.PI) / 180 };
    case "model":
      return { pos: d.pos, rotY: d.rotDeg[1] };
  }
}