// Probe the P4 rigs on the CPU solver: npx vite-node tools/probe-p4.ts [furnace|expansion|hotplate|multimeter]
import { CpuSolver } from "../src/sim/cpu";
import { expansionTest, furnaceTest, hotplateTest, meltedFraction, multimeterTest, type Experiment, type Sample } from "../src/sim/experiments";
import { BENCH_MATERIALS } from "../src/sim/materials";
import { expansionCoefficient, measuredConductivity, meterResistance, resistivity } from "../src/sim/results";

function run(exp: Experiment, every = 20, cap = 200000) {
  const s = new CpuSolver(exp.lattice);
  const out: Sample[] = [];
  let n = 0;
  while (!exp.done && n < cap) {
    s.step(exp.next());
    if (++n % every === 0) out.push(exp.read(exp.lattice.out));
  }
  if (!out.length) out.push(exp.read(exp.lattice.out));
  return { out, n };
}
const which = process.argv[2] ?? "all";
for (const m of BENCH_MATERIALS) {
  const row: string[] = [m.name.padEnd(15)];
  if (which === "all" || which === "expansion") {
    const e = expansionTest({ materialId: m.id });
    const { out, n } = run(e);
    const dmg = Array.from({ length: e.lattice.n }, (_, i) => e.lattice.state[i * 12 + 3]).reduce((a, b) => Math.max(a, b), 0);
    row.push(`exp a=${expansionCoefficient(e, out)?.toFixed(2)} (table ${m.expansion}) steps ${n} dmg ${dmg.toFixed(2)}`);
  }
  if (which === "all" || which === "hotplate") {
    const e = hotplateTest({ materialId: m.id });
    const { out, n } = run(e);
    row.push(`hot k=${measuredConductivity(e)?.toPrecision(3)} (table ${m.thermalConductivity}) t=${out.at(-1)!.strain.toFixed(0)}s steps ${n}`);
  }
  if (which === "all" || which === "furnace") {
    const e = furnaceTest({ materialId: m.id, furnaceT: 1000 });
    const { out, n } = run(e);
    row.push(`furnace core=${out.at(-1)!.stress.toFixed(0)} t=${out.at(-1)!.strain.toFixed(0)}s melted=${meltedFraction(e.lattice).toFixed(2)} steps ${n}`);
  }
  if (which === "all" || which === "multimeter") {
    const e = multimeterTest({ materialId: m.id });
    e.next();
    const R = meterResistance([e.read(e.lattice.out)])!;
    row.push(`R=${R.toPrecision(3)} rho=${resistivity(e, R).toPrecision(3)} (table ${m.resistivity})`);
  }
  console.log(row.join("  "));
}
