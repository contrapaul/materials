import { describe, expect, it } from "vitest";
import { CpuSolver } from "../../src/sim/cpu";
import { STATE_STRIDE } from "../../src/sim/lattice";
import { materialById, materialByName, SHEET_IDS } from "../../src/sim/materials";
import { sheetOf, VEHICLE, vehicleGrid, vehicleTest, type VehicleExperiment, type VehicleOptions } from "../../src/sim/vehicle";
import { measuresOf } from "../../src/training/measures";

// The vehicle scene reads the lattice's own bonds, so these run the solver,
// on a car of voxels twice the size: each run takes seconds.
const H = 0.1;
const id = (name: string) => materialByName(name).id;
const [FRONT, CABIN, ENGINE] = SHEET_IDS;

interface Run { exp: VehicleExperiment; samples: { strain: number; stress: number }[] }
const runs = new Map<string, Run>();
/** Runs a crash once, however many tests read it. */
function crash(o: Partial<VehicleOptions> & { body?: string } = {}): Run {
  const { body = "mild steel", ...rest } = o;
  const key = JSON.stringify(o);
  const had = runs.get(key);
  if (had) return had;
  const exp = vehicleTest({ materialId: id(body), front: 1, cabin: 3, speed: 50, h: H, ...rest });
  const solver = new CpuSolver(exp.lattice);
  const samples = [];
  for (let k = 0; !exp.done && k < 2000; k++) {
    for (let i = 0; i < 25 && !exp.done; i++) solver.step(exp.next());
    samples.push(exp.read(exp.lattice.out));
  }
  expect(exp.done).toBe(true);
  const run = { exp, samples };
  runs.set(key, run);
  return run;
}

describe("vehicle shape", () => {
  it("a hollow nose and cabin with openings, the engine behind the bumper, both sides alike", () => {
    const g = vehicleGrid();
    const at = (x: number, y: number, z: number) => g.cells[x + g.nx * (y + g.ny * z)];
    const mid = Math.floor(g.nz / 2);
    expect(at(8, 0, mid)).toBe(FRONT);
    expect(at(8, 5, mid)).toBe(0);
    expect(at(8, g.bulkhead - 1, mid)).toBe(ENGINE);
    expect(at(8, g.bulkhead, mid)).toBe(CABIN);
    expect(at(20, g.bulkhead + 8, 0)).toBe(0); // side window
    expect(at(5, g.bulkhead + 8, 0)).toBe(CABIN); // door
    for (let z = 0; z < g.nz; z++) for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) expect(at(x, y, z)).toBe(at(x, y, g.nz - 1 - z));
  });

  it("the full car fits the voxel budget", () => {
    expect(() => vehicleTest({ materialId: id("mild steel"), front: 1, cabin: 3, speed: 50 })).not.toThrow();
  });

  it("thicker sheet is stronger and heavier in proportion; the softening never weakens it", () => {
    const steel = materialByName("mild steel");
    const a = sheetOf(steel, 0.01, 0.5), b = sheetOf(steel, 0.02, 0.5);
    expect(b.yield / a.yield).toBeCloseTo(2, 6);
    expect(b.density / a.density).toBeCloseTo(2, 6);
    expect(a.yield).toBeCloseTo(steel.yield * 0.01 * 0.5, 6);
    const light = vehicleTest({ materialId: steel.id, front: 1, cabin: 1, speed: 50 }).vehicle;
    const heavy = vehicleTest({ materialId: steel.id, front: 1, cabin: 5, speed: 50 }).vehicle;
    expect(heavy.shellMass).toBeGreaterThan(2 * light.shellMass);
    expect(heavy.mass - heavy.shellMass).toBeCloseTo(VEHICLE.kit, 6);
    expect(materialById(steel.id).E).toBe(200);
  });
});

describe("crash into a wall", () => {
  it("a soft nose on a strong cabin saves the driver", () => {
    const { exp, samples } = crash();
    const s = exp.vehicle;
    expect(s.peak).toBeLessThan(VEHICLE.limit);
    expect(s.intrusion).toBeLessThan(VEHICLE.space);
    expect(s.stopping).toBeGreaterThan(200);
    const m = measuresOf(exp, samples);
    expect(m.peak).toBeCloseTo(s.peak, 6);
    expect(m.cabinLost).toBeCloseTo(s.intrusion * 100, 6);
  }, 120000);

  it("too stiff stops too hard; a weak cabin behind a strong nose is crushed", () => {
    const stiff = crash({ front: 4, cabin: 5 }).exp.vehicle;
    expect(stiff.peak).toBeGreaterThan(VEHICLE.limit);
    expect(stiff.intrusion).toBeLessThan(VEHICLE.space);
    const weak = crash({ front: 4, cabin: 1 }).exp.vehicle;
    expect(weak.peak).toBeLessThan(VEHICLE.limit);
    expect(weak.intrusion).toBeGreaterThan(VEHICLE.space);
  }, 120000);

  it("bulkhead that breaks off counts as cabin lost", () => {
    const exp = vehicleTest({ materialId: id("glass"), front: 1, cabin: 3, speed: 50, h: H });
    const L = exp.lattice, bulk = [];
    for (let i = 0; i < L.n; i++) if (L.cell[i * 3 + 1] === exp.vehicle.bulkhead) bulk.push(i);
    exp.detach!(bulk.slice(0, bulk.length / 2));
    exp.read(L.out);
    expect(exp.vehicle.intrusion).toBeCloseTo(0.5, 1);
  });

  it("a faster car needs more room to stop", () => {
    const slow = crash({ speed: 30 }).exp.vehicle, fast = crash().exp.vehicle;
    expect(fast.stopping).toBeGreaterThan(2 * slow.stopping);
  }, 120000);

  it("a glass car shatters and gives no protection", () => {
    const s = crash({ body: "glass" }).exp.vehicle;
    expect(s.flat).toBe(true);
    expect(s.peak).toBeGreaterThan(0.8 * s.rigid);
    expect(s.intrusion).toBe(1);
  }, 180000);

  it("the wall's push over the stopping distance takes up the car's energy", () => {
    const { exp, samples } = crash();
    const W = exp.vehicle.mass * 9.81;
    let work = 0;
    for (let i = 1; i < samples.length; i++) work += samples[i]!.stress * W * Math.max(0, samples[i]!.strain - samples[i - 1]!.strain) / 1000;
    expect(work / exp.vehicle.energy).toBeGreaterThan(0.9);
    expect(work / exp.vehicle.energy).toBeLessThan(1.1);
  }, 120000);

  it("the peak is the crash, not the push: half the push speed reads nearly the same", () => {
    const usual = crash().exp.vehicle.peak;
    const v = VEHICLE as { push: number }, was = v.push;
    try {
      v.push = was / 2;
      expect(crash({ speed: 50 }).exp.vehicle.peak / usual).toBeGreaterThan(0.85);
    } finally { v.push = was; }
  }, 120000);

  it("nothing of the car ends up inside the wall", () => {
    const L = crash().exp.lattice;
    let low = Infinity;
    for (let i = 0; i < L.n; i++) low = Math.min(low, L.state[i * STATE_STRIDE + 1]!);
    expect(low).toBeGreaterThan(-0.5);
  }, 120000);
});
