import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import {
  containerTest, dropTest, testbedTest,
  type ContainerExperiment, type DropExperiment, type Experiment, type Foundation, type Sample, type TestbedExperiment,
} from "../../src/sim/experiments";
import { STATE_STRIDE } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";
import { contentsVolume } from "../../src/sim/container";

// P5 (docs/plan/P5.md): a model block sinks in sand, cracks concrete and
// holds on bedrock; a dropped weight breaks glass and dents steel; acid
// eats a steel can and the contents pour out.

function run(exp: Experiment, every = 25, cap = 100000): Sample[] {
  const solver = new CpuSolver(exp.lattice);
  const samples: Sample[] = [];
  let step = 0;
  while (!exp.done && step < cap) {
    solver.step(exp.next());
    if (++step % every === 0) samples.push(exp.read(exp.lattice.out));
  }
  return samples;
}

const id = (name: string) => materialByName(name).id;
const cracked = (e: Experiment) => {
  let c = 0;
  for (let i = 0; i < e.lattice.n; i++) if (e.lattice.state[i * STATE_STRIDE + 3]! > 0.3) c++;
  return c;
};

describe("test bed", () => {
  const bed = (foundation: Foundation, pressure: number, size: [number, number] = [12, 6]) => {
    const e = testbedTest({ foundation, pressure, bed: size, block: 4 }) as TestbedExperiment;
    run(e);
    return e;
  };
  test("a 150 kPa block sinks in sand and holds on a concrete slab and on bedrock", () => {
    expect(bed("sand", 150).testbed.result).toBe("sank");
    const slab = bed("slab", 150);
    expect(slab.testbed.result).toBe("held");
    expect(cracked(slab)).toBeLessThan(10);
    const rock = bed("bedrock", 150);
    expect(rock.testbed.result).toBe("held");
    expect(rock.testbed.settlement!).toBeLessThan(0.05);
    expect(cracked(rock)).toBe(0);
  });
  // On the game's own bed: the smaller one's slab is weaker (gives way at 2,000).
  // About 45 s alone, so it gets longer than the usual 60 s on a busy machine.
  test("a 4,000 kPa block cracks the slab and goes through it", () => {
    const slab = bed("slab", 4000, [16, 8]);
    expect(slab.testbed.result).toBe("sank");
    expect(slab.testbed.gaveWay).toBe(true);
    expect(cracked(slab)).toBeGreaterThan(50);
  }, 180000);
  test("bedrock holds a 4,000 kPa block", () => {
    expect(bed("bedrock", 4000).testbed.result).toBe("held");
  });
  // The soft clay's strength is 25 kPa, and that is what it carries here.
  test("a 50 kPa block holds on sand and sinks in soft clay", () => {
    expect(bed("sand", 50).testbed.result).toBe("held");
    expect(bed("clay", 50).testbed.result).toBe("sank");
  });
  test("held means held at rest: the ground still pushes back with the building's pressure", () => {
    for (const f of ["sand", "slab"] as const) expect(bed(f, 50).testbed.push!).toBeGreaterThanOrEqual(50);
  });
  test("an oak raft spreads a heavy block over the sand", () => {
    expect(bed("raft", 400).testbed.result).toBe("held");
  });
});

describe("drop tower", () => {
  const drop = (name: string, height: number) => {
    const e = dropTest({ materialId: id(name), mass: 1, height }) as DropExperiment;
    const s = run(e, 5);
    return { result: e.drop.result, dent: s.at(-1)!.strain };
  };
  test("glass and concrete break from 10 cm; steel and aluminium dent less than a millimetre", () => {
    expect(drop("glass", 0.1).result).toBe("broke");
    expect(drop("concrete", 0.1).result).toBe("broke");
    for (const m of ["mild steel", "aluminium"]) {
      const d = drop(m, 0.1);
      expect(d.result).toBe("held");
      expect(d.dent).toBeLessThan(1);
    }
  });
  test("acrylic holds from 10 cm and breaks from 1 m", () => {
    expect(drop("acrylic", 0.1).result).toBe("held");
    expect(drop("acrylic", 1).result).toBe("broke");
  });
  test("a higher drop dents steel deeper", () => {
    expect(drop("mild steel", 1).dent).toBeGreaterThan(drop("mild steel", 0.1).dent);
  });
});

describe("container", () => {
  const fill = (name: string, contents: string, seed = 1) => {
    const e = containerTest({ materialId: id(name), contents, seed }) as ContainerExperiment;
    let frames = 0, leakedAt = -1;
    while (!e.done && frames < 5000) {
      e.next();
      frames++;
      if (leakedAt < 0 && e.container.holes.length) leakedAt = e.container.time / 86400;
    }
    return { c: e.container, leakedAt, exp: e };
  };
  test("acid eats a steel can and the contents pour out", () => {
    const { c, leakedAt, exp } = fill("mild steel", "acid");
    expect(leakedAt).toBeGreaterThan(30);
    expect(leakedAt).toBeLessThan(120);
    expect(contentsVolume(c)).toBe(0);
    let gone = 0;
    for (let i = 0; i < exp.lattice.n; i++) if (exp.lattice.state[i * STATE_STRIDE + 10] === 1) gone++;
    expect(gone).toBeGreaterThan(0);
  });
  test("the pour plays out over seconds of frames, not in one", () => {
    const e = containerTest({ materialId: id("mild steel"), contents: "acid" }) as ContainerExperiment;
    let pouring = 0;
    for (let f = 0; f < 5000 && !e.done; f++) {
      e.next();
      if (e.container.flow > 0) pouring++;
    }
    expect(pouring).toBeGreaterThan(60);
  });
  test("acid eats aluminium faster than steel", () => {
    expect(fill("aluminium", "acid").leakedAt).toBeLessThan(fill("mild steel", "acid").leakedAt);
  });
  test("salt water only thins a steel can in five years; glass is never touched", () => {
    const steel = fill("mild steel", "salt water");
    expect(steel.leakedAt).toBe(-1);
    expect(steel.c.lost).toBeGreaterThan(0);
    const glass = fill("glass", "acid");
    expect(glass.leakedAt).toBe(-1);
    expect(glass.c.lost).toBe(0);
  });
  test("the same seed gives the same holes", () => {
    const a = fill("mild steel", "acid", 7).leakedAt, b = fill("mild steel", "acid", 7).leakedAt;
    expect(a).toBe(b);
  });
});
