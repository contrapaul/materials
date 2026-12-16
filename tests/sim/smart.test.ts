import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { layupTest, type Layup, type Sample } from "../../src/sim/experiments";
import { STATE_STRIDE } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";
import { BEHAVIOURS, SMART, smartTest, type Behaviour, type SmartExperiment } from "../../src/sim/smart";

// P6 (docs/plan/P6.md): fibre direction changes the tensile result of a
// lay-up, and each smart material shows its effect where the ordinary one
// beside it shows none.

const id = (name: string) => materialByName(name).id;

describe("lay-up", () => {
  const peak = (fibre: string, layup: Layup) => {
    const exp = layupTest({ fibreId: fibre === "none" ? 0 : id(fibre), layup });
    const s = new CpuSolver(exp.lattice);
    const samples: Sample[] = [];
    let step = 0;
    while (!exp.done) {
      s.step(exp.next());
      if (++step % 10 === 0) samples.push(exp.read(exp.lattice.out));
    }
    const e = samples.find((x) => x.strain >= 0.004)!;
    return { uts: Math.max(...samples.map((x) => x.stress)), E: e.stress / e.strain / 1000 };
  };
  const epoxy = peak("none", "0").uts;

  test.each([["carbon fibre"], ["glass fibre"]])("%s: along the fibres beats across them, cross-ply in between", (fibre) => {
    const along = peak(fibre, "0"), across = peak(fibre, "90"), cross = peak(fibre, "0/90");
    const f = materialByName(fibre), m = materialByName("epoxy");
    // Half the voxels are fibre. The lattice lands a third or so below the
    // rule of mixtures, because the bonds between fibre and epoxy take the
    // epoxy's stiffness.
    const mix = 0.5 * f.uts + 0.5 * m.E * 1e3 * (f.uts / (f.E * 1e3));
    expect(along.uts).toBeGreaterThan(0.6 * mix);
    expect(along.uts).toBeLessThan(1.1 * mix);
    expect(along.E).toBeGreaterThan(0.6 * (0.5 * f.E + 0.5 * m.E));
    expect(across.uts).toBeGreaterThan(0.5 * epoxy);
    expect(across.uts).toBeLessThan(1.1 * epoxy);
    expect(cross.uts).toBeGreaterThan(0.25 * along.uts);
    // Half the plies run along the pull and half across it: their shares
    // added up are the most a cross-ply can carry.
    expect(cross.uts).toBeLessThan(0.5 * (along.uts + across.uts));
    expect(along.uts).toBeGreaterThan(8 * across.uts);
  });

  test("carbon is about three times stiffer than glass along the fibres", () => {
    const r = peak("carbon fibre", "0").E / peak("glass fibre", "0").E;
    expect(r).toBeGreaterThan(2.5);
    expect(r).toBeLessThan(3.5);
  });
});

function play(behaviour: Behaviour, material?: string, choice?: number) {
  const exp = smartTest({ behaviour, material, choice }) as SmartExperiment;
  const samples: Sample[] = [];
  let frames = 0;
  while (!exp.done && frames < 20000) {
    exp.next();
    samples.push(exp.read(exp.lattice.out));
    frames++;
  }
  return { exp, s: exp.smart, samples, frames };
}

describe("smart bench", () => {
  test.each(BEHAVIOURS.map((b) => [b]))("%s runs to done in 2 to 60 seconds of frames, both materials", (b) => {
    for (const m of SMART[b].materials) {
      const { exp, frames } = play(b, m);
      expect(exp.done).toBe(true);
      expect(frames).toBeGreaterThan(120);
      expect(frames).toBeLessThan(3600);
      expect(exp.solverless).toBe(true);
    }
  });

  test("piezo: 100 N on the PZT disc gives about 50 V; ten times the force, ten times the volts; glass gives none", () => {
    const v = (choice: number, m?: string) => play("piezo", m, choice).s.peak!;
    expect(v(1)).toBeGreaterThan(45);
    expect(v(1)).toBeLessThan(55);
    expect(v(2) / v(1)).toBeCloseTo(10, 5);
    expect(v(1, "glass")).toBe(0);
    // Back to nothing once let go.
    expect(play("piezo").s.voltage).toBe(0);
  });

  test("shape memory: nitinol goes back to straight in 90 C water, partly at 60, not at 40; steel stays bent", () => {
    const run = (choice: number, m?: string) => play("shapeMemory", m, choice).s;
    const hot = run(2);
    expect(hot.recovered).toBe(1);
    expect(hot.angle).toBe(0);
    const warm = run(1).recovered!;
    expect(warm).toBeGreaterThan(0.2);
    expect(warm).toBeLessThan(0.8);
    expect(run(0).recovered).toBe(0);
    const steel = run(2, "mild steel");
    expect(steel.recovered).toBe(0);
    expect(steel.angle).toBeGreaterThan(150);
  });

  test("shape memory: the wire's ends rise into a U while it bends", () => {
    const exp = smartTest({ behaviour: "shapeMemory", material: "mild steel" });
    for (let f = 0; f < 150; f++) exp.next();
    const L = exp.lattice;
    const end = L.state[0 * STATE_STRIDE + 1]!, mid = L.state[20 * STATE_STRIDE + 1]!;
    expect(end - mid).toBeGreaterThan(10);
  });

  test("photochromic: a UV lamp darkens the lens to under 30% and it fades again; sunlight less; a desk lamp and plain glass not at all", () => {
    const darkest = (choice: number, m?: string) => Math.min(...play("photochromic", m, choice).samples.map((x) => x.stress));
    expect(darkest(0)).toBeLessThan(30);
    expect(darkest(1)).toBeGreaterThan(darkest(0));
    expect(darkest(1)).toBeLessThan(60);
    expect(darkest(2)).toBe(90);
    expect(darkest(0, "glass")).toBe(90);
    expect(play("photochromic").s.light).toBeGreaterThan(70);
  });

  test("MR fluid: the field makes it hundreds of times harder to push through; oil ignores it", () => {
    const force = (b: Behaviour, choice: number, m?: string) => play(b, m, choice).s.force!;
    const on = force("mrFluid", 3), off = force("mrFluid", 0);
    expect(on).toBeGreaterThan(15);
    expect(on).toBeLessThan(30);
    expect(on / off).toBeGreaterThan(1000);
    expect(force("mrFluid", 1)).toBeLessThan(force("mrFluid", 2));
    expect(force("mrFluid", 3, "silicone oil")).toBe(force("mrFluid", 0, "silicone oil"));
  });

  test("ER fluid: same idea with a voltage, about ten times weaker than MR", () => {
    const er = play("erFluid", undefined, 3).s.force!, mr = play("mrFluid", undefined, 3).s.force!;
    expect(mr / er).toBeGreaterThan(5);
    expect(mr / er).toBeLessThan(30);
    expect(er / play("erFluid", undefined, 0).s.force!).toBeGreaterThan(100);
  });

  test("thermoelectric: 80 K across the module gives about 4 V, in proportion; copper gives none", () => {
    const hot = play("thermoelectric", undefined, 2);
    expect(hot.s.deltaT).toBeGreaterThan(79);
    expect(hot.s.voltage).toBeGreaterThan(3.8);
    expect(hot.s.voltage).toBeLessThan(4.3);
    for (const x of hot.samples) if (x.strain > 0) expect(x.stress / x.strain).toBeCloseTo(0.0508, 4);
    expect(play("thermoelectric", "copper", 2).s.voltage).toBe(0);
    // The hot side is drawn hot, the top at room temperature.
    const L = hot.exp.lattice;
    for (let i = 0; i < L.n; i++) {
      const t = L.state[i * STATE_STRIDE + 9]!;
      expect(L.cell[i * 3 + 1] === 0 ? t > 90 : L.cell[i * 3 + 1] === 2 ? t === 20 : true).toBe(true);
    }
  });

  test("a material not on the rig is refused", () => {
    expect(() => smartTest({ behaviour: "piezo", material: "copper" })).toThrow();
  });
});
