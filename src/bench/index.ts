import * as THREE from "three";
import type { BenchDef, BenchSession } from "../core/types";
import { tensileTest, pressTest, type Experiment } from "../sim/experiments";
import { CpuSolver } from "../sim/cpu";
import { materialByName } from "../sim/materials";
import { createRigView } from "../specimen/index";

// P1 skeleton stub, owned by the bench role. Walk within reach of a bench,
// press use (E): the camera jumps to the bench view, a default test runs on
// the CPU solver, and use again leaves. No prompt, no tween, no panel, no
// GPU solver: those are the bench role's task.

const DEFAULT_REACH = 1.6;
const STEPS_PER_FRAME = 40;

export class Benches {
  /** The bench in use, or null while walking. */
  active: (BenchSession & { exp: Experiment; solver: CpuSolver }) | null = null;
  readonly group = new THREE.Group();

  constructor(readonly defs: BenchDef[], scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** The nearest bench within reach of the player's feet, or null. */
  nearest(feet: THREE.Vector3): BenchDef | null {
    let best: BenchDef | null = null;
    let bestD = Infinity;
    for (const d of this.defs) {
      const dist = Math.hypot(d.pos[0] - feet.x, d.pos[2] - feet.z);
      if (dist <= (d.reach ?? DEFAULT_REACH) && dist < bestD) { best = d; bestD = dist; }
    }
    return best;
  }

  /** camera: where the view is now, so a bench can move it smoothly. */
  enter(def: BenchDef, camera: THREE.PerspectiveCamera) {
    void camera;
    const exp = def.kind === "tensile"
      ? tensileTest({ materialId: materialByName("mild steel").id, width: 4, length: 24 })
      : pressTest({ materialId: materialByName("modelling clay").id, size: [12, 12, 12] });
    const view = createRigView(exp);
    view.group.position.set(...def.pos);
    view.group.rotation.y = def.facing;
    this.group.add(view.group);
    this.active = { def, view, exp, solver: new CpuSolver(exp.lattice) };
  }

  exit() {
    if (!this.active) return;
    this.group.remove(this.active.view!.group);
    this.active.view!.dispose();
    this.active = null;
  }

  /** Steps the active test; call once per render frame. */
  update() {
    const a = this.active;
    if (!a) return;
    for (let i = 0; i < STEPS_PER_FRAME && !a.exp.done; i++) a.solver.step(a.exp.next());
    a.view!.update(1);
  }

  /** Puts the camera on the active bench's view. */
  placeCamera(camera: THREE.PerspectiveCamera) {
    const d = this.active!.def;
    const c = d.camera ?? defaultCamera(d);
    camera.position.set(...c.pos);
    camera.lookAt(...c.target);
  }
}

/** In front of and above the bench top, looking at it. */
export function defaultCamera(d: BenchDef) {
  const back = 0.9;
  return {
    pos: [d.pos[0] + Math.sin(d.facing) * back, d.pos[1] + 0.45, d.pos[2] + Math.cos(d.facing) * back] as [number, number, number],
    target: [d.pos[0], d.pos[1] + 0.12, d.pos[2]] as [number, number, number],
  };
}
