// Pure camera easing for bench enter/exit. No DOM.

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
