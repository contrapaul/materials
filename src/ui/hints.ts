import type { Action } from "../core/input";

// Control hints, worded for the device: a touch screen has no keys, so its
// hints name the on-screen buttons. Pure, so the wording can be tested.

/** The touch layer's buttons, bottom to top on the right edge. */
export const TOUCH_BUTTONS: readonly { label: string; action: Action }[] = [
  { label: "Use", action: "use" },
  { label: "Notebook", action: "notebook" },
];

export function hints(touch: boolean) {
  return touch
    ? {
        start: `Left side: stick to walk. Right side: drag to look. Buttons: ${TOUCH_BUTTONS.map((b) => b.label.toLowerCase()).join(", ")}.`,
        status: "Stick to walk, drag to look.",
        bench: (kind: string, locked: boolean) => (locked ? `Locked: ${kind} bench` : `Use: ${kind} bench`),
      }
    : {
        start: "WASD: walk. Shift: sprint. Space: jump. E: use. N: notebook. Click: grab the mouse.",
        status: "Click to look around. WASD to walk, E at a bench, N for the notebook.",
        bench: (kind: string, locked: boolean) => (locked ? `Locked: ${kind} bench` : `E: use ${kind} bench`),
      };
}

/** Whether this device takes touch input. */
export function isTouchDevice(): boolean {
  return "ontouchstart" in window || (navigator.maxTouchPoints ?? 0) > 0;
}
