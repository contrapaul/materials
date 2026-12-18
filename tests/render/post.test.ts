import { describe, expect, it } from "vitest";
import { wantEffects } from "../../src/render/post";
import type { QualityData } from "../../src/render/quality";
import renderJson from "../../data/render.json";

// G7: contact shading and bloom on `high` only, with a switch; `medium` and
// `low` never load their code.

const presets = (renderJson as unknown as QualityData).quality.presets;

/** Every source file's text, by path. */
const sources = import.meta.glob("../../src/**/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("effects (G7)", () => {
  it("are on for high only", () => {
    expect(presets.high!.effects).toBe(true);
    expect(presets.medium!.effects).toBe(false);
    expect(presets.low!.effects).toBe(false);
  });

  it("load only where the preset, the URL and the switch all allow", () => {
    expect(wantEffects(presets.high!, "", true)).toBe(true);
    expect(wantEffects(presets.high!, "", false)).toBe(false);
    expect(wantEffects(presets.high!, "?effects=off", true)).toBe(false);
    expect(wantEffects(presets.medium!, "", true)).toBe(false);
    expect(wantEffects(presets.low!, "", true)).toBe(false);
  });

  it("keep the passes in one file, reached only by a dynamic import", () => {
    for (const [file, text] of Object.entries(sources)) {
      if (!file.endsWith("post-passes.ts")) {
        expect(/postprocessing\//.test(text), file).toBe(false);
        expect(/^import[^;]*post-passes/m.test(text), file).toBe(false);
      }
    }
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(sources["../../src/render/post.ts"]).toMatch(/await import\("\.\/post-passes"\)/);
  });
});
