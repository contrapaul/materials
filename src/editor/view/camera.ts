// The editor camera, ported from DART's camera.ts: wheel zoom toward the
// point under the cursor, middle drag pan, right drag look, Alt + left drag
// orbit, WASD/Q/E fly. Pure maths in exported functions for testing.
import * as THREE from "three";

export const CAM = {
  flySpeed: 9,
  fastSpeed: 26,
  lookSpeed: 0.004,
  orbitSpeed: 0.006,
  zoomStep: 0.15,
  minDistance: 0.5,
  fallbackDistance: 20,
  openBack: 10,
  openUp: 6,
  handleSize: 0.7,
};

export function dolly(pos: THREE.Vector3, target: THREE.Vector3, deltaY: number): THREE.Vector3 {
  const d = pos.distanceTo(target);
  const notches = Math.max(-5, Math.min(5, deltaY / 100));
  const next = Math.max(CAM.minDistance, d * Math.pow(1 - CAM.zoomStep, -notches));
  const dir = pos.clone().sub(target).normalize();
  return target.clone().addScaledVector(dir, next);
}

export function metresPerPixel(fovDeg: number, viewHeight: number, distance: number): number {
  return (2 * distance * Math.tan((fovDeg * Math.PI) / 360)) / Math.max(1, viewHeight);
}

export function orbit(camera: THREE.Camera, pivot: THREE.Vector3, yaw: number, pitch: number) {
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const limit = Math.PI / 2 - 0.05;
  const now = Math.asin(Math.max(-1, Math.min(1, forward.y)));
  const turnPitch = Math.max(-limit, Math.min(limit, now + pitch)) - now;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    .multiply(new THREE.Quaternion().setFromAxisAngle(right, turnPitch));
  camera.position.sub(pivot).applyQuaternion(q).add(pivot);
  camera.quaternion.premultiply(q);
}

export function openCameraSpot(start: { pos: [number, number, number]; yaw: number }) {
  const back = CAM.openBack;
  return {
    pos: [start.pos[0] + Math.sin(start.yaw) * back, start.pos[1] + CAM.openUp, start.pos[2] + Math.cos(start.yaw) * back] as [number, number, number],
    target: [start.pos[0], start.pos[1], start.pos[2]] as [number, number, number],
  };
}

type Drag = { kind: "look" | "pan" | "orbit"; x: number; y: number; pivot: THREE.Vector3; distance: number };

export class EditorCamera {
  private drag: Drag | null = null;
  private keys = new Set<string>();
  /** Set when an orbit ends, read (and cleared) by the view's click. */
  swallowClick = false;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private canvas: HTMLCanvasElement,
    private pickAt: (ndcX: number, ndcY: number) => THREE.Vector3 | null,
  ) {
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    window.addEventListener("pointermove", (e) => this.move(e));
    window.addEventListener("pointerup", (e) => this.up(e));
    window.addEventListener("blur", () => { this.stop(); this.keys.clear(); });
    canvas.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
  }

  get busy(): boolean { return this.drag !== null; }

  keyDown(code: string) { this.keys.add(code); }
  keyUp(code: string) { this.keys.delete(code); }

  update(dt: number) {
    const k = this.keys;
    const speed = (k.has("ShiftLeft") || k.has("ShiftRight") ? CAM.fastSpeed : CAM.flySpeed) * dt;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();
    if (k.has("KeyW")) move.add(forward);
    if (k.has("KeyS")) move.sub(forward);
    if (k.has("KeyD")) move.add(right);
    if (k.has("KeyA")) move.sub(right);
    if (k.has("KeyE")) move.y += 1;
    if (k.has("KeyQ")) move.y -= 1;
    if (move.lengthSq() > 0) this.camera.position.addScaledVector(move.normalize(), speed);
  }

  private ndc(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1];
  }

  private target(e: { clientX: number; clientY: number }): THREE.Vector3 {
    const [x, y] = this.ndc(e);
    const hit = this.pickAt(x, y);
    if (hit) return hit;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    return ray.ray.at(CAM.fallbackDistance, new THREE.Vector3());
  }

  private down(e: PointerEvent) {
    const kind = e.button === 2 ? "look" : e.button === 1 ? "pan" : e.button === 0 && e.altKey ? "orbit" : null;
    if (!kind) return;
    e.preventDefault();
    const pivot = kind === "look" ? this.camera.position.clone() : this.target(e);
    this.drag = { kind, x: e.clientX, y: e.clientY, pivot, distance: this.camera.position.distanceTo(pivot) };
    this.canvas.style.cursor = kind === "pan" ? "grabbing" : kind === "orbit" ? "move" : "";
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    const cam = this.camera;
    if (d.kind === "look") {
      const euler = new THREE.Euler().setFromQuaternion(cam.quaternion, "YXZ");
      euler.y -= dx * CAM.lookSpeed;
      euler.x = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, euler.x - dy * CAM.lookSpeed));
      cam.quaternion.setFromEuler(euler);
    } else if (d.kind === "pan") {
      const m = metresPerPixel(cam.fov, this.canvas.clientHeight, d.distance);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      cam.position.addScaledVector(right, -dx * m).addScaledVector(up, dy * m);
    } else {
      orbit(cam, d.pivot, -dx * CAM.orbitSpeed, -dy * CAM.orbitSpeed);
    }
  }

  private up(e: PointerEvent) {
    if (!this.drag) return;
    const kind = this.drag.kind;
    if ((kind === "look" && e.button === 2) || (kind === "pan" && e.button === 1) || (kind === "orbit" && e.button === 0)) {
      if (kind === "orbit") this.swallowClick = true;
      this.stop();
    }
  }

  private stop() { this.drag = null; this.canvas.style.cursor = ""; }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const deltaY = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    this.camera.position.copy(dolly(this.camera.position, this.target(e), deltaY));
  }
}
