import { describe, expect, it } from "vitest";
import bridges from "../../data/bridges.json";
import { CpuSolver } from "../../src/sim/cpu";
import { bridgeGrid, bridgeTest, BRIDGE_DESIGNS, BUILDER, customDesign, frameVoxels, jointAt, jointGrid, RISING, toggleMember, type BridgeExperiment, type BridgeOptions, type Member } from "../../src/sim/bridge";
import { SLOTS } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";
import { measuresOf } from "../../src/training/measures";

// The bridge scene reads the lattice's own bonds, so these run the solver.
// A half-length span (48 voxels) settles about four times faster than the
// real one (a bend's slowest swing goes as the span squared), so each run
// takes seconds.
const SPAN = 48;
const id = (name: string) => materialByName(name).id;

function run(o: Partial<BridgeOptions> & { materialId: number; design: number; load: number }, maxSteps: number, holdAt?: number): BridgeExperiment {
  const exp = bridgeTest({ span: SPAN, settle: 1000, speed: 20, ...o });
  if (holdAt !== undefined) exp.bridge.cart[0] = holdAt;
  const solver = new CpuSolver(exp.lattice);
  let steps = 0;
  while (!exp.done && steps < maxSteps) {
    for (let i = 0; i < 25 && !exp.done; i++) { solver.step(exp.next()); steps++; }
    exp.read(exp.lattice.out);
  }
  return exp;
}

const MID = bridges.bank + SPAN / 2;
const designIndex = (d: string) => BRIDGE_DESIGNS.findIndex((x) => x.id === d);

describe("bridge shapes", () => {
  for (const d of BRIDGE_DESIGNS) {
    it(`${d.label}: every voxel joins the banks, and the halves match`, () => {
      const g = bridgeGrid(d, 1);
      const at = (x: number, y: number, z: number) => g.cells[x + g.nx * (y + g.ny * z)]!;
      // Flood from the left bank along the lattice's 18 bonds.
      const seen = new Uint8Array(g.cells.length);
      const queue: number[] = [];
      for (let y = 0; y < g.ny; y++) for (let z = 0; z < g.nz; z++) if (at(0, y, z)) { const k = g.nx * (y + g.ny * z); seen[k] = 1; queue.push(k); }
      while (queue.length) {
        const k = queue.pop()!;
        const x = k % g.nx, y = Math.floor(k / g.nx) % g.ny, z = Math.floor(k / (g.nx * g.ny));
        for (const [dx, dy, dz] of SLOTS) {
          const X = x + dx, Y = y + dy, Z = z + dz;
          if (X < 0 || Y < 0 || Z < 0 || X >= g.nx || Y >= g.ny || Z >= g.nz || !at(X, Y, Z)) continue;
          const j = X + g.nx * (Y + g.ny * Z);
          if (!seen[j]) { seen[j] = 1; queue.push(j); }
        }
      }
      let filled = 0, reached = 0, mirrored = 0;
      for (let k = 0; k < g.cells.length; k++) {
        if (!g.cells[k]) continue;
        filled++;
        if (seen[k]) reached++;
        const x = k % g.nx, rest = Math.floor(k / g.nx);
        if (g.cells[g.nx - 1 - x + g.nx * rest]) mirrored++;
      }
      expect(reached).toBe(filled);
      expect(mirrored / filled).toBeGreaterThan(0.97);
      // The deck runs the whole length and width, so the cart has a road.
      for (let x = 0; x < g.nx; x++) for (let z = 0; z < g.nz; z++) expect(at(x, bridges.deck - 1, z)).toBeGreaterThan(0);
    });
  }

  it("the bridge's mass is its voxels times the material's density", () => {
    const exp = bridgeTest({ materialId: id("oak"), design: 0, load: 1 });
    const oak = materialByName("oak");
    expect(exp.bridge.mass).toBeCloseTo(exp.lattice.n * bridges.h ** 3 * oak.density * 1000, 6);
  });
});

describe("bridge under a load", () => {
  it("the cart's weight goes onto the deck: twice the load, twice the sag (elastic)", () => {
    // Read both at the same moment: the response is linear, settled or not.
    // Loads well above the deck's own weight (1.3 kg), which sags it too.
    const a = run({ materialId: id("mild steel"), design: 0, load: 100, speed: 0 }, 2000, MID);
    const b = run({ materialId: id("mild steel"), design: 0, load: 200, speed: 0 }, 2000, MID);
    expect(a.bridge.sink).toBeGreaterThan(0);
    expect(b.bridge.sink / a.bridge.sink).toBeCloseTo(2, 1);
  }, 60000);

  it("shape matters: a glass truss sags a fraction of a glass deck under the same load", () => {
    const deck = run({ materialId: id("glass"), design: 0, load: 20, speed: 0 }, 3000, MID);
    const truss = run({ materialId: id("glass"), design: designIndex("warren"), load: 20, speed: 0 }, 3000, MID);
    expect(deck.bridge.result).not.toBe("collapsed");
    expect(truss.bridge.sink).toBeLessThan(deck.bridge.sink / 5);
  }, 60000);

  it("a glass deck breaks under 500 kg and the cart falls; a steel one bends and holds", () => {
    const glass = run({ materialId: id("glass"), design: 0, load: 500, speed: 0 }, 6000, MID);
    expect(glass.bridge.result).toBe("collapsed");
    const steel = run({ materialId: id("mild steel"), design: 0, load: 500, speed: 0 }, 3000, MID);
    expect(steel.bridge.result).not.toBe("collapsed");
  }, 60000);

  it("a cart rolls from bank to bank and the run ends", () => {
    const exp = run({ materialId: id("mild steel"), design: designIndex("warren"), load: 10 }, 8000);
    expect(exp.bridge.result).toBe("crossed");
    expect(exp.done).toBe(true);
    expect(exp.bridge.cart[0]).toBeCloseTo(bridges.bank + SPAN - bridges.cart.footprint[0]! / 2, 5);
  }, 60000);
});

describe("bridge builder", () => {
  it("joints sit on the deck's top row and builder.joint apart; the last column ends the span", () => {
    const { cols, rows } = jointGrid();
    expect(jointAt(0, 0)).toEqual([bridges.bank, bridges.deck - 1]);
    expect(jointAt(1, 2)).toEqual([bridges.bank + BUILDER.joint, bridges.deck - 1 + 2 * BUILDER.joint]);
    expect(jointAt(cols - 1, 0)[0]).toBe(bridges.bank + bridges.span - 1);
    expect(rows).toBe(BUILDER.rows + 1);
  });

  it("picking the ends of a member adds it, and again (either way round) takes it away", () => {
    let m: Member[] = [];
    m = toggleMember(m, [0, 0], [1, 1]);
    expect(m).toEqual([[0, 0, 1, 1]]);
    m = toggleMember(m, [2, 0], [1, 1]);
    expect(m).toHaveLength(2);
    m = toggleMember(m, [1, 1], [0, 0]);
    expect(m).toEqual([[2, 0, 1, 1]]);
    expect(toggleMember(m, [3, 1], [3, 1])).toEqual(m);
  });

  it("the budget fits the Warren truss, and nothing built is in an empty frame", () => {
    const warren = BRIDGE_DESIGNS.find((d) => d.id === "warren")!;
    expect(frameVoxels(warren)).toBeLessThanOrEqual(BUILDER.budget);
    expect(frameVoxels(customDesign([]))).toBe(0);
  });

  it("a built truss is one piece with the deck, and much stiffer than the deck alone", () => {
    // A Pratt-like truss on the test span: a top chord on row 2 with posts
    // and diagonals down to the deck.
    const { cols } = jointGrid(SPAN);
    const m: Member[] = [];
    for (let c = 0; c < cols - 1; c++) {
      m.push([c, c === 0 ? 0 : 2, c + 1, c + 1 === cols - 1 ? 0 : 2]);
      if (c > 0) m.push([c, 0, c, 2]);
      m.push(c < (cols - 1) / 2 ? [c, 0, c + 1, 2] : [c, 2, c + 1, 0]);
    }
    const g = bridgeGrid(customDesign(m), 1, SPAN);
    expect(g.ny).toBeGreaterThan(bridges.deck + 2 * BUILDER.joint);
    const deck = run({ materialId: id("glass"), design: 0, load: 20, speed: 0 }, 3000, MID);
    const built = run({ materialId: id("glass"), design: 0, custom: m, load: 20, speed: 0 }, 3000, MID);
    expect(built.bridge.design.label).toBe(BUILDER.label);
    expect(built.bridge.sink).toBeLessThan(deck.bridge.sink / 5);
  }, 60000);
});

describe("rising load", () => {
  it("the load grows at mid-span until the bridge breaks, and the run reports what broke it", () => {
    const exp = bridgeTest({ materialId: id("glass"), design: 0, load: 0, rising: true, span: SPAN, settle: 1000 });
    const solver = new CpuSolver(exp.lattice);
    const samples: { strain: number; stress: number }[] = [];
    while (!exp.done && samples.length < 4000) {
      for (let i = 0; i < 25 && !exp.done; i++) solver.step(exp.next());
      samples.push(exp.read(exp.lattice.out));
    }
    const b = exp.bridge;
    expect(b.result).toBe("collapsed");
    expect(exp.units).toEqual({ x: "mm", y: "kg" });
    // The graph: the load only climbs, up to the one that broke it, then 0.
    const up = samples.filter((s) => s.stress > 0).map((s) => s.stress);
    for (let i = 1; i < up.length; i++) expect(up[i]!).toBeGreaterThanOrEqual(up[i - 1]!);
    expect(samples.at(-1)!.stress).toBe(0);
    expect(b.load).toBeGreaterThan(50);
    // It waits while the cracked deck falls: no higher than when it cracked.
    const cracked = samples.find((x) => x.strain > 2)!;
    expect(b.load / cracked.stress).toBeLessThan(1.03);
    expect(b.load).toBeGreaterThanOrEqual(up.at(-1)!);
    const measured = measuresOf(exp, samples);
    expect(measured.breakLoad).toBeCloseTo(b.load, 6);
    expect(measured.loadPerGram).toBeCloseTo((b.load * 1000) / b.mass, 6);
    expect(measured.carried).toBeUndefined();
  }, 120000);

  it("a bridge that never breaks ends the run at the most the rig can load", () => {
    // The load alone, no solver: the bridge stays where it is.
    const exp = bridgeTest({ materialId: id("mild steel"), design: 0, load: 0, rising: true, span: SPAN, settle: 100 });
    let steps = 0;
    while (!exp.done && steps < 1e6) { exp.next(); if (++steps % 100 === 0) exp.read(exp.lattice.out); }
    expect(exp.bridge.result).toBe("held");
    expect(exp.bridge.load).toBe(RISING.most);
  });
});
