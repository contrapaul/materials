import { describe, it, expect } from "vitest";
import { loadSettings, saveSettings, clampSensitivity, DEFAULT_SETTINGS, SETTINGS_KEY, MIN_SENS, MAX_SENS } from "../../src/ui/settings";

function memStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    _map: map,
  };
}

describe("settings", () => {
  it("returns defaults for missing or broken storage", () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memStorage())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memStorage({ [SETTINGS_KEY]: "not json{" }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings({ getItem: () => { throw new Error("denied"); } })).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps sensitivity into range", () => {
    expect(clampSensitivity(0)).toBe(MIN_SENS);
    expect(clampSensitivity(1)).toBe(MAX_SENS);
    expect(clampSensitivity(NaN)).toBe(DEFAULT_SETTINGS.mouseSensitivity);
  });

  it("saves and loads", () => {
    const s = memStorage();
    saveSettings(s, { mouseSensitivity: 0.004, invertY: true, effects: true });
    expect(loadSettings(s)).toEqual({ mouseSensitivity: 0.004, invertY: true, effects: true });
  });

  it("save clamps and coerces, and never throws", () => {
    const s = memStorage();
    saveSettings(s, { mouseSensitivity: 99, invertY: "yes" as unknown as boolean, effects: false });
    expect(loadSettings(s)).toEqual({ mouseSensitivity: MAX_SENS, invertY: false, effects: false });
    expect(() => saveSettings(null, DEFAULT_SETTINGS)).not.toThrow();
    expect(() => saveSettings({ setItem: () => { throw new Error("quota"); } }, DEFAULT_SETTINGS)).not.toThrow();
  });
});
