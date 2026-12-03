import { CpuSolver } from "../src/sim/cpu";
import { LAYUPS, layupTest, type Layup, type Sample } from "../src/sim/experiments";
import { materialByName } from "../src/sim/materials";

// P6 lay-up probe: peak stress and initial stiffness per fibre and lay-up.
// Run: npx vite-node tools/probe-p6.ts
for (const fibre of ["carbon fibre", "glass fibre", "none"]) {
  for (const layup of Object.keys(LAYUPS) as Layup[]) {
    if (fibre === "none" && layup !== "0") continue;
    const exp = layupTest({ fibreId: fibre === "none" ? 0 : materialByName(fibre).id, layup });
    const s = new CpuSolver(exp.lattice);
    const samples: Sample[] = [];
    let step = 0;
    const t0 = performance.now();
    while (!exp.done) {
      s.step(exp.next());
      if (++step % 10 === 0) samples.push(exp.read(exp.lattice.out));
    }
    const peak = samples.reduce((a, b) => (b.stress > a.stress ? b : a));
    const e = samples.find((x) => x.strain >= 0.004)!;
    console.log(fibre.padEnd(13), layup.padEnd(8), "peak", peak.stress.toFixed(0), "MPa at", peak.strain.toFixed(4), " E", (e.stress / e.strain / 1000).toFixed(1), "GPa", ((performance.now() - t0) / 1000).toFixed(1), "s", exp.lattice.n, "nodes");
  }
}
