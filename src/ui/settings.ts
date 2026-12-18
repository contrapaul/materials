// Settings storage: mouse sensitivity, invert Y and effects, saved to localStorage.
// Pure functions with an injected storage so tests run headless.

export interface UiSettings {
  mouseSensitivity: number;
  invertY: boolean;
  /** Contact shading and bloom, where the preset has them (G7). */
  effects: boolean;
}

export const SETTINGS_KEY = "materials-lab-settings";
export const DEFAULT_SETTINGS: UiSettings = { mouseSensitivity: 0.0022, invertY: false, effects: true };
export const MIN_SENS = 0.0005;
export const MAX_SENS = 0.01;

export function clampSensitivity(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_SETTINGS.mouseSensitivity;
  return Math.min(MAX_SENS, Math.max(MIN_SENS, v));
}

export function loadSettings(storage: Pick<Storage, "getItem"> | null): UiSettings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    return {
      mouseSensitivity: clampSensitivity(typeof parsed.mouseSensitivity === "number" ? parsed.mouseSensitivity : DEFAULT_SETTINGS.mouseSensitivity),
      invertY: parsed.invertY === true,
      effects: parsed.effects !== false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(storage: Pick<Storage, "setItem"> | null, s: UiSettings): void {
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify({
      mouseSensitivity: clampSensitivity(s.mouseSensitivity),
      invertY: s.invertY === true,
      effects: s.effects !== false,
    }));
  } catch {
    // Private mode or quota: settings just do not persist.
  }
}
