// OPS-04: three picture presets, picked by a URL value. The picker is pure
// so it can be tested headless; the pages read the one resolved choice.
import renderJson from "../../data/render.json";
import { isTouchDevice } from "../ui/hints";

export interface QualityPreset {
  pixelRatioMax: number;
  antialias: boolean;
  shadows: boolean;
  /** The room's own lights cast too, not just the lamp over the bench. */
  roomShadows: boolean;
  shadowMapMax: number;
  debrisMax: number;
  breakoffMaxPieces: number;
  /** Contact shading and bloom (G7). Off: their code is never loaded. */
  effects: boolean;
}

export interface QualityData {
  quality: {
    default: string;
    /** The default on a phone, a tablet or anything else with a touch screen. */
    touchDefault: string;
    presets: Record<string, QualityPreset>;
  };
}

export interface QualityChoice {
  name: string;
  preset: QualityPreset;
}

/** `?quality=low` gives low; a missing or unknown value gives the default
 *  for the device. */
export function pickQuality(search: string, data: QualityData, touch = false): QualityChoice {
  const requested = new URLSearchParams(search).get("quality");
  const name = requested && data.quality.presets[requested] ? requested : touch ? data.quality.touchDefault : data.quality.default;
  return { name, preset: data.quality.presets[name]! };
}

/** The page's choice, resolved once from location.search. */
export const QUALITY = pickQuality(
  typeof location === "undefined" ? "" : location.search,
  renderJson as QualityData,
  typeof window !== "undefined" && isTouchDevice(),
);
