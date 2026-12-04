import { afterEach, beforeEach, expect, test } from "vitest";
import { Input } from "../../src/core/input";

// A click on the view takes the mouse (pointer lock) only when the game
// allows it: never while a bench panel or the notebook is open, where a
// stray click hid the cursor.

type Handler = (e?: unknown) => void;
function target() {
  const on: Record<string, Handler[]> = {};
  return {
    on,
    addEventListener(type: string, fn: Handler) { (on[type] ??= []).push(fn); },
    fire(type: string, e?: unknown) { for (const fn of on[type] ?? []) fn(e); },
  };
}

const g = globalThis as Record<string, unknown>;
const saved: Record<string, unknown> = {};
beforeEach(() => {
  for (const k of ["window", "document"]) saved[k] = g[k];
  g.window = target();
  g.document = { ...target(), pointerLockElement: null };
});
afterEach(() => { for (const k of Object.keys(saved)) g[k] = saved[k]; });

function setup() {
  const canvas = { ...target(), requests: 0, requestPointerLock() { this.requests++; return Promise.resolve(); } };
  const input = new Input(canvas as unknown as HTMLCanvasElement);
  input.setReady();
  return { canvas, input };
}

test("a click on the view asks for the mouse when allowed", () => {
  const { canvas } = setup();
  canvas.fire("click");
  expect(canvas.requests).toBe(1);
});

test("no request while the game says no (bench panel or notebook open)", () => {
  const { canvas, input } = setup();
  input.lockAllowed = () => false;
  canvas.fire("click");
  expect(canvas.requests).toBe(0);
});
