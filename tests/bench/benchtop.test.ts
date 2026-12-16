import { describe, expect, test } from "vitest";
import { benchTopFor } from "../../src/bench/top";
import type { BenchDef, Prim } from "../../src/core/types";

const def = { id: "b", kind: "impact", pos: [-4.2, 0.92, 3.8], facing: Math.PI } as BenchDef;
const top: Prim = { id: "top", shape: "box", pos: [-4.2, 0.88, 3.8], size: [2.4, 0.08, 0.9], colour: "#000", behaviour: "solid" };

describe("benchTopFor (P11 debris)", () => {
  test("picks a mat over the top it lies on, whichever comes first", () => {
    const steel = { ...top, pos: [-4.2, 0.875, 3.8] as Prim["pos"] };
    const mat = { ...top, id: "mat", pos: [-4.2, 0.9175, 3.8] as Prim["pos"], size: [2.32, 0.005, 0.82] as Prim["size"] };
    for (const prims of [[steel, mat], [mat, steel]]) expect(benchTopFor(def, prims).size).toEqual(mat.size);
  });
  test("uses the solid prim the bench stands on", () => {
    expect(benchTopFor(def, [top])).toEqual({ centre: [-4.2, 0.88, 3.8], size: [2.4, 0.08, 0.9], rotY: 0 });
  });
  test("ignores decor, other heights and prims the bench is not over", () => {
    const decor = { ...top, behaviour: "decor" as const };
    const low = { ...top, pos: [-4.2, 0.25, 3.8] as [number, number, number] };
    const away = { ...top, pos: [3, 0.88, 3.8] as [number, number, number] };
    expect(benchTopFor(def, [decor, low, away])).toEqual({ centre: [-4.2, 0.91, 3.8], size: [1, 0.02, 1], rotY: Math.PI });
  });
  test("a turned top: the footprint test turns with it", () => {
    const turned = { ...top, size: [0.9, 0.08, 2.4] as [number, number, number], pos: [-4.2, 0.88, 3.0] as [number, number, number], rot: [0, 90, 0] as [number, number, number] };
    // Turned 90 degrees, the 0.9 by 2.4 top runs along x, so (-4.2, 3.8) is off it.
    expect(benchTopFor(def, [turned]).size).toEqual([1, 0.02, 1]);
    const r = benchTopFor({ ...def, pos: [-3.2, 0.92, 3.0] }, [turned]);
    expect(r.size).toEqual([0.9, 0.08, 2.4]);
    expect(r.rotY).toBeCloseTo(Math.PI / 2);
  });
});
