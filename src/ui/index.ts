import type { Input } from "../core/input";
import { settings as inputSettings } from "../core/input";
import { loadSettings, saveSettings, MIN_SENS, MAX_SENS, type UiSettings } from "./settings";
import { stickVector } from "./stick";
import { hints, isTouchDevice, TOUCH_BUTTONS } from "./hints";
import "./ui.css";

// Start overlay, pause overlay, settings and touch controls.
// The mouse is free: the overlays sit above the canvas and clicks on them
// ask for the pointer lock directly (the input's own click handler only
// fires on the canvas).

export interface Ui {
  readonly paused: boolean;
  update(inBench: boolean): void;
  /** No pause screen until the next click takes the mouse: the player has
   *  just left a bench with Escape. */
  waitForClick(): void;
}

const STICK_RADIUS = 56;

/** onEffects: given only where the preset has effects; the settings then
 *  show an Effects switch, and it is called with the stored choice at once
 *  and on every change. */
export function createUi(input: Input, canvas: HTMLCanvasElement, onEffects?: (on: boolean) => void): Ui {
  const doc = canvas.ownerDocument;
  const root = doc.createElement("div");
  root.className = "lab-ui";
  canvas.parentElement?.appendChild(root);

  const startOverlay = overlay(root, "lab-start");
  const pauseOverlay = overlay(root, "lab-pause");
  const touchLayer = doc.createElement("div");
  touchLayer.className = "lab-touch";
  touchLayer.style.display = "none";
  root.appendChild(touchLayer);

  const stored = loadSettings(safeStorage());
  inputSettings.mouseSensitivity = stored.mouseSensitivity;
  inputSettings.invertY = stored.invertY;

  let started = false;
  let paused = false;
  let waiting = false;
  const isTouch = isTouchDevice();

  function overlay(parent: HTMLElement, cls: string) {
    const el = doc.createElement("div");
    el.className = cls;
    el.hidden = true;
    parent.appendChild(el);
    return el;
  }

  function settingsPanel(parent: HTMLElement) {
    const wrap = doc.createElement("div");
    wrap.className = "lab-settings";
    const label = doc.createElement("label");
    label.textContent = "Mouse sensitivity";
    const slider = doc.createElement("input");
    slider.type = "range";
    slider.min = String(MIN_SENS);
    slider.max = String(MAX_SENS);
    slider.step = "0.0001";
    slider.value = String(stored.mouseSensitivity);
    const invert = doc.createElement("label");
    invert.className = "lab-check";
    const check = doc.createElement("input");
    check.type = "checkbox";
    check.checked = stored.invertY;
    invert.appendChild(check);
    invert.appendChild(doc.createTextNode(" Invert Y"));
    const effects = doc.createElement("label");
    effects.className = "lab-check";
    const fx = doc.createElement("input");
    fx.type = "checkbox";
    fx.checked = stored.effects;
    effects.appendChild(fx);
    effects.appendChild(doc.createTextNode(" Effects"));

    const apply = () => {
      const s: UiSettings = {
        mouseSensitivity: Number(slider.value),
        invertY: check.checked,
        effects: fx.checked,
      };
      inputSettings.mouseSensitivity = s.mouseSensitivity;
      inputSettings.invertY = s.invertY;
      saveSettings(safeStorage(), s);
    };
    slider.addEventListener("input", apply);
    check.addEventListener("change", apply);
    fx.addEventListener("change", () => { apply(); onEffects?.(fx.checked); });

    wrap.appendChild(label);
    wrap.appendChild(slider);
    wrap.appendChild(invert);
    if (onEffects) wrap.appendChild(effects);
    parent.appendChild(wrap);
  }

  // Start overlay content: title, controls, settings.
  const title = doc.createElement("h1");
  title.textContent = "Materials Lab";
  const controls = doc.createElement("p");
  controls.className = "lab-controls";
  controls.textContent = hints(isTouch).start;
  const hint = doc.createElement("p");
  hint.className = "lab-hint";
  hint.textContent = isTouch ? "Tap to start" : "Click to start";
  startOverlay.append(title, controls, hint);
  settingsPanel(startOverlay);
  onEffects?.(stored.effects);

  const pauseHint = doc.createElement("p");
  pauseHint.className = "lab-hint";
  pauseHint.textContent = "Click to resume";
  const pauseTitle = doc.createElement("h2");
  pauseTitle.textContent = "Paused";
  pauseOverlay.append(pauseTitle, pauseHint);

  startOverlay.addEventListener("click", (e) => {
    if (e.target instanceof HTMLInputElement) return;
    started = true;
    input.requestLock();
  });
  pauseOverlay.addEventListener("click", () => input.requestLock());

  // Touch controls: left half stick, right half look, buttons on the right edge.
  if (isTouch) buildTouch(touchLayer);

  function buildTouch(layer: HTMLElement) {
    const stickZone = doc.createElement("div");
    stickZone.className = "lab-stick-zone";
    const stickBase = doc.createElement("div");
    stickBase.className = "lab-stick-base";
    const stickKnob = doc.createElement("div");
    stickKnob.className = "lab-stick-knob";
    stickBase.appendChild(stickKnob);
    stickZone.appendChild(stickBase);
    const lookZone = doc.createElement("div");
    lookZone.className = "lab-look-zone";
    const buttons = TOUCH_BUTTONS.map(({ label, action }, i) => {
      const b = doc.createElement("button");
      b.className = "lab-btn";
      b.type = "button";
      b.textContent = label;
      b.style.setProperty("--slot", String(i)); // stacked up from the bottom
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        input.simulatePress(action);
      });
      return b;
    });
    layer.append(stickZone, lookZone, ...buttons);

    let stickId: number | null = null;
    let originX = 0, originY = 0;
    stickZone.addEventListener("pointerdown", (e) => {
      if (stickId !== null) return;
      stickId = e.pointerId;
      stickZone.setPointerCapture(e.pointerId);
      originX = e.clientX; originY = e.clientY;
      stickBase.style.left = `${originX}px`;
      stickBase.style.top = `${originY}px`;
      stickBase.hidden = false;
      moveKnob(0, 0);
    });
    stickZone.addEventListener("pointermove", (e) => {
      if (e.pointerId !== stickId) return;
      const v = stickVector(e.clientX - originX, originY - e.clientY, STICK_RADIUS);
      input.moveOverride = { x: v.x, y: v.y };
      moveKnob(v.x * STICK_RADIUS, -v.y * STICK_RADIUS);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== stickId) return;
      stickId = null;
      input.moveOverride = null;
      stickBase.hidden = true;
    };
    stickZone.addEventListener("pointerup", endStick);
    stickZone.addEventListener("pointercancel", endStick);

    let lookId: number | null = null;
    let lastX = 0, lastY = 0;
    lookZone.addEventListener("pointerdown", (e) => {
      if (lookId !== null) return;
      lookId = e.pointerId;
      lookZone.setPointerCapture(e.pointerId);
      lastX = e.clientX; lastY = e.clientY;
    });
    lookZone.addEventListener("pointermove", (e) => {
      if (e.pointerId !== lookId) return;
      input.touchLook((e.clientX - lastX) * 1.4, (e.clientY - lastY) * 1.4);
      lastX = e.clientX; lastY = e.clientY;
    });
    const endLook = (e: PointerEvent) => { if (e.pointerId === lookId) lookId = null; };
    lookZone.addEventListener("pointerup", endLook);
    lookZone.addEventListener("pointercancel", endLook);

    function moveKnob(dx: number, dy: number) {
      stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  }

  function safeStorage(): Storage | null {
    try { return window.localStorage; } catch { return null; }
  }

  return {
    get paused() { return paused; },
    waitForClick() { waiting = true; },
    update(b: boolean) {
      const touch = isTouch;
      if (b) {
        startOverlay.hidden = true;
        pauseOverlay.hidden = true;
        if (touch) touchLayer.style.display = "none";
        paused = false;
        return;
      }
      if (!started) {
        startOverlay.hidden = false;
        pauseOverlay.hidden = true;
        if (touch) touchLayer.style.display = "none";
        paused = true;
        return;
      }
      if (input.locked) {
        waiting = false;
        startOverlay.hidden = true;
        pauseOverlay.hidden = true;
        if (touch) touchLayer.style.display = "block";
        paused = false;
        return;
      }
      // Lost the lock while walking: pause. Touch devices have no lock, so
      // once started they stay unpaused with the touch layer visible.
      if (isTouch) {
        startOverlay.hidden = true;
        pauseOverlay.hidden = true;
        touchLayer.style.display = "block";
        paused = false;
        return;
      }
      startOverlay.hidden = true;
      pauseOverlay.hidden = waiting;
      if (touch) touchLayer.style.display = "none";
      paused = true;
    },
  };
}
