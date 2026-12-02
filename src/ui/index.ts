import type { Input } from "../core/input";

// P1 skeleton stub, owned by the player role: click the canvas to take the
// mouse. The start overlay, pause, settings and touch controls are the
// player role's task.

export interface Ui {
  /** True while the game should not move (overlay or pause showing). */
  readonly paused: boolean;
  /** Once per render frame. inBench: a bench view is up (the mouse is free). */
  update(inBench: boolean): void;
}

export function createUi(input: Input, canvas: HTMLCanvasElement): Ui {
  let inBench = false;
  canvas.addEventListener("click", () => { if (!inBench) input.requestLock(); });
  return {
    paused: false,
    update(b) { inBench = b; },
  };
}
