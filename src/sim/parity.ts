import { CpuSolver } from "./cpu";
import { latticePullTest, pressTest, type Experiment } from "./experiments";
import { helmetTest } from "./helmet";
import { vehicleTest } from "./vehicle";
import { FURNITURE, furnitureTest } from "./furniture";
import { createGpuSolver, MAX_STEPS_PER_BATCH } from "./gpu";
import { STATE_STRIDE, type Lattice } from "./lattice";
import { materialByName } from "./materials";
import type { StepParams } from "./params";

// GPU against CPU: cpu.ts and solver.wgsl are meant to be the same step.
// This runs both on the same cases with the same step params and says how
// far apart they end up. It needs WebGPU, so it runs in the browser:
// `await lab.parity()` in the game's console. Run it after any change to
// either solver.

export interface ParityResult {
  name: string;
  steps: number;
  /** Largest gap between the two runs' node positions, voxels. */
  position: number;
  /** Largest gap in the force output, as a share of the largest force. */
  force: number;
  /** Bonds broken in one run and not the other. */
  bonds: number;
  /** Within the bands below. */
  ok: boolean;
}

/** How close the two solvers must stay. Measured 2026-12-15 (Apple GPU):
 *  the steel pull stays within 6e-6 voxels for 2,000 steps; the clay press
 *  drifts to 3.4e-3 voxels and 0.5% of the force while the platen yields
 *  the block (a node or two yielding a step apart in 32-bit floats), then
 *  holds there to the end of the run. A real difference in the step keeps
 *  growing past these. */
export const PARITY_BANDS = { position: 0.01, force: 0.02 };

/** Cases that load the lattice past yield and into contact. */
export const PARITY_CASES: { name: string; make: () => Experiment }[] = [
  { name: "steel pull past yield", make: () => latticePullTest({ materialId: materialByName("mild steel").id, width: 4, length: 12, strainRate: 0.05, maxStrain: 1 }) },
  { name: "clay press", make: () => pressTest({ materialId: materialByName("modelling clay").id, size: [6, 6, 6], strainRate: 0.2 }) },
  // Two materials, the ball, and the floor.
  { name: "small helmet", make: () => helmetTest({ materialId: materialByName("ABS").id, liner: "helmet foam", thickness: 3, height: 1, radius: 6 }) },
  // Sheet materials, a driven tail, and the floor as a wall.
  { name: "small car", make: () => vehicleTest({ materialId: materialByName("mild steel").id, front: 1, cabin: 3, speed: 50, h: 0.1 }) },
  // Gravity loads that turn, and joints. read() puts the sitter on and this
  // check never calls it, so start with the sitter already seated.
  { name: "chair", make: () => {
    const e = furnitureTest({ materialId: materialByName("oak").id, design: 1, thickness: 2, joint: 1, move: 1, load: 600 });
    for (let i = 0; i < FURNITURE.settle; i++) e.next();
    e.read(e.lattice.out);
    return e;
  } },
];

/** How far apart two lattices built the same way have ended up. */
export function compareLattices(a: Lattice, b: Lattice): Omit<ParityResult, "name" | "steps"> {
  let position = 0, forceGap = 0, forceMax = 0, bonds = 0;
  for (let i = 0; i < a.n; i++) {
    for (let k = 0; k < 3; k++) {
      const j = i * STATE_STRIDE + k;
      position = Math.max(position, Math.abs(a.state[j]! - b.state[j]!));
    }
  }
  for (let i = 0; i < a.out.length; i++) {
    forceGap = Math.max(forceGap, Math.abs(a.out[i]! - b.out[i]!));
    forceMax = Math.max(forceMax, Math.abs(a.out[i]!));
  }
  for (let i = 0; i < a.nbr.length; i++) if ((a.nbr[i] === -1) !== (b.nbr[i] === -1)) bonds++;
  const force = forceGap / Math.max(forceMax, 1e-12);
  return { position, force, bonds, ok: position <= PARITY_BANDS.position && force <= PARITY_BANDS.force && bonds === 0 };
}

/** Runs every case on both solvers; null when there is no WebGPU. */
export async function gpuParity(steps = 2000): Promise<ParityResult[] | null> {
  const results: ParityResult[] = [];
  for (const c of PARITY_CASES) {
    const onCpu = c.make(), onGpu = c.make();
    const gpu = await createGpuSolver(onGpu.lattice);
    if (!gpu) return null;
    const cpu = new CpuSolver(onCpu.lattice);
    const params: StepParams[] = [];
    for (let i = 0; i < steps && !onCpu.done; i++) {
      const p = { ...onCpu.next() };
      params.push(p);
      cpu.step(p);
    }
    for (let i = 0; i < params.length; i += MAX_STEPS_PER_BATCH) await gpu.run(params.slice(i, i + MAX_STEPS_PER_BATCH));
    await gpu.readBonds();
    gpu.destroy();
    results.push({ name: c.name, steps: params.length, ...compareLattices(onCpu.lattice, onGpu.lattice) });
  }
  return results;
}
