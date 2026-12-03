// Probe runs for the P3 rigs: prints readings per material, CPU solver.
import { CpuSolver } from "../src/sim/cpu";
import { impactTest, hardnessTest, scaleTest, type Experiment, type Sample } from "../src/sim/experiments";
import { BENCH_MATERIALS } from "../src/sim/materials";

function run(exp: Experiment, every = 20): Sample[] {
  const s = new CpuSolver(exp.lattice);
  const out: Sample[] = [];
  let k = 0;
  while (!exp.done) { s.step(exp.next()); if (++k % every === 0) out.push(exp.read(exp.lattice.out)); }
  return out;
}
const which = process.argv[2] ?? "all";
for (const m of BENCH_MATERIALS) {
  const row: string[] = [m.name.padEnd(15)];
  if (which === "all" || which === "scale") {
    const exp = scaleTest({ materialId: m.id });
    const s = run(exp);
    const f = s[s.length - 1].stress;
    const mass = f / 9.81, vol = exp.lattice.n * exp.lattice.h ** 3;
    row.push(`mass ${(mass * 1000).toFixed(1)} g  dens ${(mass / vol).toFixed(0)} (table ${m.density})`);
  }
  if (which === "all" || which === "hardness") {
    const t = performance.now();
    const s = run(hardnessTest({ materialId: m.id }));
    const peak = Math.max(...s.map((x) => x.stress));
    const at = s.find((x) => x.strain >= 0.5)?.stress ?? NaN;
    row.push(`hard peak ${peak.toFixed(1)} MPa  @0.5mm ${at.toFixed(1)}  ratio/yield ${(peak / m.yield).toFixed(2)} ${(performance.now() - t).toFixed(0)}ms`);
  }
  if (which === "all" || which === "impact") {
    const t = performance.now();
    const s = run(impactTest({ materialId: m.id }));
    let e = 0; for (let i = 1; i < s.length; i++) e += 0.5 * (s[i].stress + s[i - 1].stress) * (s[i].strain - s[i - 1].strain);
    const peak = Math.max(...s.map((x) => x.stress));
    row.push(`impact E ${e.toFixed(3)} J  peak ${peak.toFixed(3)} kN  end ${s[s.length - 1].strain.toFixed(1)} mm ${(performance.now() - t).toFixed(0)}ms`);
  }
  console.log(row.join(" | "));
}
