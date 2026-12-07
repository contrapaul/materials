import { describe, expect, test } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { materialByName } from "../../src/sim/materials";
import { projectileTest, type ProjectileExperiment } from "../../src/sim/experiments";
import { findIslands } from "../../src/sim/islands";

/** Runs as the bench does: every 100 steps, loose pieces (not the clamped
 *  sheet) are handed to debris and the rig told to ignore them. */
function run(exp: ProjectileExperiment, every = 25) {
  const solver = new CpuSolver(exp.lattice);
  const gone = new Uint8Array(exp.lattice.n);
  let step = 0;
  while (!exp.done && step < 200000) {
    solver.step(exp.next());
    if (++step % every === 0) exp.read(exp.lattice.out);
    if (step % 100 === 0)
      findIslands(exp.lattice).forEach((isl, k) => {
        if (k === 0 || isl.pinned || gone[isl.nodes[0]!]) return;
        for (const i of isl.nodes) gone[i] = 1;
        exp.detach!(isl.nodes);
      });
  }
  exp.read(exp.lattice.out);
  return exp.projectile;
}

const id = (name: string) => materialByName(name).id;

describe("projectile (P11)", () => {
  test("a slow small ball dents a steel sheet and stops", () => {
    const p = run(projectileTest({ materialId: id("mild steel"), size: 12, thickness: 2, radius: 2, mass: 0.00088, speed: 5 }));
    expect(p.result).toBe("held");
    expect(p.energyLeft).toBe(0);
    expect(p.dent).toBeGreaterThan(0);
    expect(p.exitSpeed).toBe(0);
  });

  test("a fast heavy ball goes through a thin glass sheet and keeps some speed", () => {
    const p = run(projectileTest({ materialId: id("glass"), size: 12, thickness: 1, radius: 2, mass: 0.0327, speed: 100 }));
    expect(p.result).toBe("through");
    expect(p.exitSpeed).toBeGreaterThan(0);
    expect(p.exitSpeed).toBeLessThan(100);
    // Energy kept: what it arrived with less what the sheet took.
    expect(0.5 * 0.0327 * p.exitSpeed ** 2).toBeCloseTo(p.energyLeft, 6);
    expect(p.energy).toBeCloseTo(0.5 * 0.0327 * 100 ** 2, 6);
  });

  test("the ball starts clear of the sheet and the edges are held", () => {
    const exp = projectileTest({ materialId: id("aluminium"), size: 10, thickness: 2, radius: 3, mass: 0.007, speed: 10 });
    const [, by, , r] = exp.next().sphere;
    expect(by - r).toBeGreaterThan(1.99); // top face at y 1.5, half a voxel clear
    const L = exp.lattice;
    for (let i = 0; i < L.n; i++) {
      const x = L.cell[i * 3]!, z = L.cell[i * 3 + 2]!;
      const edge = x === 0 || z === 0 || x === 9 || z === 9;
      expect(L.nodeU[i * 4 + 1]).toBe(edge ? 1 : 0);
    }
    expect(exp.release).toBe("free");
  });
});

describe("projectile release (P11)", () => {
  test("an 8 mm steel ball at 100 m/s shatters 2 mm glass and goes through (loose shards do not hold it)", () => {
    const p = run(projectileTest({ materialId: id("glass"), size: 24, thickness: 2, radius: 4, mass: 0.0021, speed: 100 }));
    expect(p.result).toBe("through");
    expect(p.exitSpeed).toBeGreaterThan(10);
  }, 120000);

  test("the plug under the ball leaves with the ball; a piece off to the side keeps its own motion", () => {
    const exp = projectileTest({ materialId: id("glass"), size: 12, thickness: 1, radius: 2, mass: 0.0327, speed: 100 });
    run(exp);
    const piece = (x: number) => ({ nodes: [0], mass: 1e-5, centre: [x, -3, 5.5] as [number, number, number], pinned: false, velocity: [0, 0, 0] as [number, number, number], spin: [0, 0, 0] as [number, number, number] });
    const v = exp.throw!(piece(5.5))!;
    expect(v[1]).toBeCloseTo(-exp.projectile.exitSpeed, 6);
    expect(exp.throw!(piece(0))).toBeNull();
  });
});
