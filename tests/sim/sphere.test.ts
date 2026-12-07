import { describe, expect, test } from "vitest";
import { boxGrid, buildLattice, STATE_STRIDE } from "../../src/sim/lattice";
import { materialByName } from "../../src/sim/materials";
import { CpuSolver } from "../../src/sim/cpu";
import { defaultParams } from "../../src/sim/params";

// P11: a rigid ball the solver pushes nodes away from (the projectile).
describe("sphere contact", () => {
  const steel = materialByName("mild steel").id;
  const setup = (radius: number) => {
    const L = buildLattice(boxGrid(3, 1, 3, steel), 0.001);
    const p = defaultParams();
    p.gravity = [0, 0, 0];
    // Centre 1.2 above the middle node (x 1, y 0, z 1): its cube reaches
    // 0.5 up, so a radius 1 ball overlaps it by 0.3.
    p.sphere = [1, 1.2, 1, radius];
    const s = new CpuSolver(L);
    s.step(p);
    return L;
  };
  const mid = 4; // x 1, y 0, z 1

  test("a node under the ball is pushed away and reports the load", () => {
    const L = setup(1);
    expect(L.state[mid * STATE_STRIDE + 5]).toBeLessThan(0); // moving down
    expect(L.out[mid * 4 + 2]).toBeGreaterThan(0);
    // A corner node is out of reach.
    expect(L.out[0 * 4 + 2]).toBe(0);
  });

  test("radius 0 is off", () => {
    const L = setup(0);
    expect(L.state[mid * STATE_STRIDE + 5]).toBe(0);
    expect(L.out[mid * 4 + 2]).toBe(0);
  });
});
