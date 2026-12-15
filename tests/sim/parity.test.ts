import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { latticePullTest } from "../../src/sim/experiments";
import { STATE_STRIDE } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";
import { compareLattices, PARITY_CASES } from "../../src/sim/parity";

// The GPU half of the parity check needs WebGPU and runs in the browser
// (`await lab.parity()`). Here: the comparison it reports, and that two
// CPU runs of each case agree exactly (the cases are repeatable).
describe("solver parity check", () => {
  const pull = () => latticePullTest({ materialId: materialByName("mild steel").id, width: 4, length: 12, strainRate: 0.05, maxStrain: 1 });

  test("identical runs compare as equal", () => {
    for (const c of PARITY_CASES) {
      const a = c.make(), b = c.make();
      const sa = new CpuSolver(a.lattice), sb = new CpuSolver(b.lattice);
      for (let i = 0; i < 200; i++) { const p = a.next(); b.next(); sa.step(p); sb.step(p); }
      const r = compareLattices(a.lattice, b.lattice);
      expect(r.position, c.name).toBe(0);
      expect(r.force, c.name).toBe(0);
      expect(r.bonds, c.name).toBe(0);
    }
  });

  test("a moved node, a changed force and a cut bond all show", () => {
    const a = pull(), b = pull();
    b.lattice.state[5 * STATE_STRIDE + 1] += 0.25;
    b.lattice.out[9] = 3;
    b.lattice.nbr[0] = -1;
    const r = compareLattices(a.lattice, b.lattice);
    expect(r.position).toBeCloseTo(0.25, 6);
    expect(r.force).toBeGreaterThan(0);
    expect(r.bonds).toBe(1);
    expect(r.ok).toBe(false);
  });
});
