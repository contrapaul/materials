import { describe, expect, test } from "vitest";
import data from "../../data/mechanisms.json";
import { camLift, mechanismTest, MECHANISMS, ratios, type MechanismExperiment } from "../../src/sim/mechanisms";
import type { Sample } from "../../src/sim/experiments";
import { STATE_STRIDE } from "../../src/sim/lattice";
import { measuresOf } from "../../src/training/measures";

// HL mechanical systems (A3.3, B3.3): mechanical advantage (MA = load /
// effort), velocity ratio (VR = effort distance / load distance) and
// efficiency (MA / VR), worked out from the setup and checked against a
// full run of the rig.

const eff = data.efficiency;
const idx = (id: string) => MECHANISMS.findIndex((m) => m.id === id);
const setup = (id: string) => MECHANISMS[idx(id)]!;

function run(id: string, load = 10) {
  const exp = mechanismTest({ setup: idx(id), load }) as MechanismExperiment;
  const samples: Sample[] = [];
  let frames = 0;
  while (!exp.done && frames++ < 10000) {
    exp.next();
    samples.push(exp.read(exp.lattice.out));
  }
  return { exp, samples, m: measuresOf(exp, samples) };
}

describe("velocity ratio, mechanical advantage, efficiency", () => {
  test("a lever's VR is the effort arm over the load arm", () => {
    expect(ratios(setup("lever1")).vr).toBeCloseTo(3, 12);
    expect(ratios(setup("lever2")).vr).toBeCloseTo(4, 12);
    expect(ratios(setup("lever3")).vr).toBeCloseTo(0.25, 12);
    expect(ratios(setup("lever1")).efficiency).toBeCloseTo(eff.pivot, 12);
  });

  test("a class 3 lever needs more effort than the load: MA under 1", () => {
    expect(ratios(setup("lever3")).ma).toBeLessThan(1);
  });

  test("a pulley block's VR is the number of supporting ropes; each wheel loses a little", () => {
    for (const n of [1, 2, 4]) {
      const r = ratios(setup(`pulley${n}`));
      expect(r.vr).toBe(n);
      expect(r.efficiency).toBeCloseTo(eff.sheave ** n, 12);
    }
  });

  test("a gear winch: VR is the crank over the drum times driven over driver teeth", () => {
    const r = ratios(setup("gears"));
    expect(r.vr).toBeCloseTo((100 / 25) * (36 / 12), 12);
    expect(r.efficiency).toBeCloseTo(eff.mesh, 12);
  });

  test("an idler gear turns the drum the other way and does not change the VR", () => {
    const plain = ratios(setup("gears")), idler = ratios(setup("idler"));
    expect(idler.vr).toBeCloseTo(plain.vr, 12);
    expect(plain.sameDirection).toBe(false);
    expect(idler.sameDirection).toBe(true);
    expect(idler.efficiency).toBeCloseTo(eff.mesh ** 2, 12);
  });

  test("compound gears multiply their ratios", () => {
    const r = ratios(setup("compound"));
    expect(r.vr).toBeCloseTo(4 * 3 * 3, 12);
    expect(r.sameDirection).toBe(true);
  });

  test("a belt keeps the direction and uses the pulley diameters", () => {
    const r = ratios(setup("belt"));
    expect(r.vr).toBeCloseTo(4 * 3, 12);
    expect(r.sameDirection).toBe(true);
    expect(r.efficiency).toBeCloseTo(eff.belt, 12);
  });

  test("MA is VR times efficiency for every setup", () => {
    for (const s of MECHANISMS) if (s.type !== "cam") {
      const r = ratios(s);
      expect(r.ma).toBeCloseTo(r.vr * r.efficiency, 12);
    }
  });
});

describe("cams", () => {
  const turn = Math.PI * 2;
  test("an eccentric cam rises and falls smoothly to twice its offset", () => {
    expect(camLift("eccentric", 0)).toBeCloseTo(0, 12);
    expect(camLift("eccentric", turn / 2)).toBeCloseTo(1, 12);
    expect(camLift("eccentric", turn / 4)).toBeCloseTo(0.5, 12);
  });
  test("a pear cam rests for half a turn, then rises and falls", () => {
    for (const a of [0, 0.5, 1, 2, 3]) expect(camLift("pear", a)).toBe(0);
    expect(camLift("pear", turn * 0.75)).toBeCloseTo(1, 12);
  });
  test("a heart cam rises and falls at a steady speed", () => {
    expect(camLift("heart", turn / 4)).toBeCloseTo(0.5, 12);
    expect(camLift("heart", turn / 2)).toBeCloseTo(1, 12);
    expect(camLift("heart", turn * 0.75)).toBeCloseTo(0.5, 12);
  });
  test("a snail cam rises slowly all the way round, then drops", () => {
    expect(camLift("snail", turn * 0.99)).toBeCloseTo(0.99, 12);
    expect(camLift("snail", turn)).toBe(0);
  });
});

describe("a run of the rig", () => {
  test.each(MECHANISMS.filter((s) => s.type !== "cam").map((s) => [s.id]))("%s lifts the load by its lift and reads its MA, VR and efficiency", (id) => {
    const s = setup(id);
    const { exp, samples, m } = run(id, 10);
    const r = ratios(s);
    const last = samples.at(-1)!;
    expect(exp.done).toBe(true);
    expect(last.stress).toBeCloseTo(s.lift, 6); // load raised, mm
    expect(last.strain).toBeCloseTo(s.lift * r.vr, 6); // effort moved, mm
    expect(m.ma).toBeCloseTo(r.ma, 6);
    expect(m.vr).toBeCloseTo(r.vr, 6);
    expect(m.efficiency).toBeCloseTo(r.efficiency * 100, 6);
    // The effort does more work than the load gets: work in is more than work out.
    const W = 10 * 9.80665;
    expect(exp.mech.effort * last.strain).toBeGreaterThan(W * last.stress);
  });

  test("more load needs more effort, in proportion", () => {
    const a = run("pulley2", 5).exp.mech.effort, b = run("pulley2", 50).exp.mech.effort;
    expect(b / a).toBeCloseTo(10, 9);
  });

  test("the crate rises with the load", () => {
    const { exp } = run("pulley4", 10);
    const L = exp.lattice;
    let dy = 0;
    for (let i = 0; i < L.n; i++) dy += L.state[i * STATE_STRIDE + 1] - L.cell[i * 3 + 1];
    // Rest height plus the lift, in crate voxels.
    expect(dy / L.n - exp.mech.restY).toBeCloseTo(200 / data.unit, 6);
  });

  test("a cam run turns the cam and reads the follower's highest lift", () => {
    const { exp, samples, m } = run("camHeart");
    expect(exp.done).toBe(true);
    expect(samples.at(-1)!.strain).toBeCloseTo(720, 6);
    expect(m.lift).toBeCloseTo(40, 6);
  });

  test("a snail cam's follower drops back to the bottom once a turn", () => {
    const { samples } = run("camSnail");
    const drops = samples.filter((s, i) => i > 0 && samples[i - 1]!.stress - s.stress > 20).length;
    expect(drops).toBe(2);
  });
});
