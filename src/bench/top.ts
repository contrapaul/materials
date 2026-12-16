import type { BenchDef, Prim } from "../core/types";
import type { WorldBox } from "../debris/index";

// P11: the box pieces thrown off a bench land on. Pure: tested headless.

/** The solid box prim the bench stands on (its top within 5 cm of the
 *  bench's height, the bench's spot inside its footprint; the nearest in
 *  height, so a mat wins over the top it lies on), else a 1 m plate just
 *  under the bench's spot. */
export function benchTopFor(def: BenchDef, prims: readonly Prim[]): WorldBox {
  let best: WorldBox | null = null, off = 0.05;
  for (const p of prims) {
    if (p.behaviour !== "solid" || p.shape !== "box") continue;
    const gap = Math.abs(p.pos[1] + p.size[1] / 2 - def.pos[1]);
    if (gap > off || (best && gap === off)) continue;
    const rotY = ((p.rot?.[1] ?? 0) * Math.PI) / 180;
    // The bench's spot in the prim's own axes.
    const dx = def.pos[0] - p.pos[0], dz = def.pos[2] - p.pos[2];
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const lx = c * dx - s * dz, lz = s * dx + c * dz;
    if (Math.abs(lx) <= p.size[0] / 2 && Math.abs(lz) <= p.size[2] / 2) {
      best = { centre: [p.pos[0], p.pos[1], p.pos[2]], size: [p.size[0], p.size[1], p.size[2]], rotY };
      off = gap;
    }
  }
  return best ?? { centre: [def.pos[0], def.pos[1] - 0.01, def.pos[2]], size: [1, 0.02, 1], rotY: def.facing };
}
