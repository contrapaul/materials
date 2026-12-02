// Probe the P5 rigs on the CPU solver: npx vite-node tools/probe-p5.ts [testbed|drop] [material]
import { CpuSolver } from "../src/sim/cpu";
import { dropTest, FOUNDATIONS, testbedTest, type DropExperiment, type TestbedExperiment, type Experiment, type Sample } from "../src/sim/experiments";
import { materialByName } from "../src/sim/materials";
import { STATE_STRIDE } from "../src/sim/lattice";

function run(exp: Experiment, every = 25, cap = 60000) {
  const s = new CpuSolver(exp.lattice);
  const out: Sample[] = [];
  let n = 0;
  while (!exp.done && n < cap) {
    s.step(exp.next());
    if (++n % every === 0) out.push(exp.read(exp.lattice.out));
  }
  return { out, n };
}
const dmg = (e: Experiment) => { let c = 0; for (let i = 0; i < e.lattice.n; i++) if (e.lattice.state[i * STATE_STRIDE + 3]! > 0.3) c++; return c; };
const which = process.argv[2] ?? "testbed";
if (which === "testbed") {
  for (const f of FOUNDATIONS) {
    const e = testbedTest({ foundation: f, pressure: Number(process.argv[3] ?? 1e9) }) as TestbedExperiment;
    const { out, n } = run(e, 25, 200000);
    const pick = [0.05, 0.1, 0.25, 0.5, 0.75, 1].map((q) => out[Math.floor(q * (out.length - 1))]!);
    console.log(f.padEnd(8), e.testbed.result, `settled ${e.testbed.settlement?.toFixed(2)}mm`, pick.map((s) => `${s.strain.toFixed(1)}s:${s.stress.toFixed(2)}mm`).join("  "), `cracked ${dmg(e)} steps ${n}`);
  }
} else {
  for (const name of ["glass", "mild steel", "aluminium", "acrylic", "oak", "concrete"]) {
    for (const H of [0.1, 1]) {
      const e = dropTest({ materialId: materialByName(name).id, mass: 1, height: H }) as DropExperiment;
      const { out, n } = run(e, 5, 80000);
      console.log(name.padEnd(12), `H ${H} ${e.drop.result} travel ${out.at(-1)!.strain.toFixed(2)}mm peak ${Math.max(...out.map((s) => s.stress)).toFixed(2)}kN left ${e.drop.energyLeft.toFixed(2)}J steps ${n} cracked ${dmg(e)}`);
    }
  }
}
if (which === "container") {
  const { containerTest } = await import("../src/sim/experiments");
  const { CONTENTS, contentsVolume } = await import("../src/sim/container");
  for (const m of ["mild steel", "aluminium", "copper", "glass", "concrete"]) {
    for (const ct of CONTENTS) {
      const e = containerTest({ materialId: materialByName(m).id, contents: ct.id }) as import("../src/sim/experiments").ContainerExperiment;
      let n = 0, firstLeak = -1;
      while (!e.done && n < 5000) { e.next(); n++; if (firstLeak < 0 && e.container.holes.length) firstLeak = e.container.time / 86400; }
      const c = e.container;
      console.log(m.padEnd(11), ct.id.padEnd(10), `leak at ${firstLeak < 0 ? "never" : firstLeak.toFixed(0) + " d"}`, `end ${(c.time / 86400).toFixed(0)} d`, `lost ${(c.lost * 1000).toFixed(2)} g`, `left ${(contentsVolume(c) * 1e6).toFixed(1)} ml`, `holes ${c.holes.length}`, `frames ${n}`);
    }
  }
}
