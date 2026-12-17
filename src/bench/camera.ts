// Pure camera easing for bench enter/exit. No DOM.

import inputJson from "../../data/input.json";

export interface Pose {
  pos: [number, number, number];
  target: [number, number, number];
}

export const ENTER_SECONDS = 0.6;

/** Smooth ease in/out for the camera move. */
export function easeInOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/** Camera pose this many seconds into the move, then clamped at the end. */
export function interpolatePose(from: Pose, to: Pose, t: number): Pose {
  const k = easeInOutCubic(t);
  const lerp = (a: number, b: number) => a + (b - a) * k;
  return {
    pos: [lerp(from.pos[0], to.pos[0]), lerp(from.pos[1], to.pos[1]), lerp(from.pos[2], to.pos[2])],
    target: [lerp(from.target[0], to.target[0]), lerp(from.target[1], to.target[1]), lerp(from.target[2], to.target[2])],
  };
}

/** Free view at a bench once the camera has arrived: drag to turn about the
 *  specimen, wheel or pinch to zoom, right drag or two fingers to move. */
export const BENCH_VIEW = {
  /** Closest and farthest the camera may be from what it looks at (m). */
  minDistance: 0.05,
  maxDistance: 3,
  /** Lowest the camera may tilt, from straight down (rad); a little under level. */
  maxPolarAngle: 1.75,
  /** One arrow key press turns or tilts this much (rad). */
  keyTurn: 0.08,
  /** One + press moves this fraction closer; - moves away by the inverse. */
  keyZoom: 0.85,
};

export interface ViewStep { turn: number; tilt: number; zoom: number }

/** What a key does to the bench view, or null if nothing. turn and tilt are
 *  added to the orbit angles; zoom multiplies the distance. */
export function viewKey(code: string): ViewStep | null {
  const k = BENCH_VIEW.keyTurn;
  switch (code) {
    case "ArrowLeft": return { turn: k, tilt: 0, zoom: 1 };
    case "ArrowRight": return { turn: -k, tilt: 0, zoom: 1 };
    case "ArrowUp": return { turn: 0, tilt: -k, zoom: 1 };
    case "ArrowDown": return { turn: 0, tilt: k, zoom: 1 };
    case "Equal": case "NumpadAdd": return { turn: 0, tilt: 0, zoom: BENCH_VIEW.keyZoom };
    case "Minus": case "NumpadSubtract": return { turn: 0, tilt: 0, zoom: 1 / BENCH_VIEW.keyZoom };
    default: return null;
  }
}

/** True for a key that takes the player back from a bench: Escape, or the
 *  use key (E) unless it is typing into a field. `tag` is the focused
 *  element's tag name, lower case. */
export function backKey(key: string, code: string, tag: string): boolean {
  if (key === "Escape") return true;
  return inputJson.keyboard.use.includes(code) && !["input", "select", "textarea"].includes(tag);
}
