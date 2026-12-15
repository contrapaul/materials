import type { Lattice } from "./lattice";
import { packParams, PARAMS_BYTES, type StepParams } from "./params";
import shaderCode from "./solver.wgsl?raw";

// The WebGPU solver. Uploads a lattice once, then runs many steps per frame
// with one dispatch each, and copies positions and readings back into the
// lattice (state and out) for drawing and for the experiment's graph. A
// readback that is still in flight is skipped, never waited on.

const PARAM_STRIDE = 256; // dynamic uniform offsets must be 256-byte aligned
export const MAX_STEPS_PER_BATCH = 512;

export async function createGpuSolver(lattice: Lattice): Promise<GpuSolver | null> {
  if (!("gpu" in navigator)) return null;
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  return new GpuSolver(device, lattice);
}

export class GpuSolver {
  private states: GPUBuffer[];
  private out: GPUBuffer;
  private params: GPUBuffer;
  private paramData = new ArrayBuffer(PARAM_STRIDE * MAX_STEPS_PER_BATCH);
  private pipeline: GPUComputePipeline;
  private groups: GPUBindGroup[];
  private readState: GPUBuffer;
  private readOut: GPUBuffer;
  private parity = 0;
  private reading = false;
  private buffers: GPUBuffer[] = [];
  private nbr: GPUBuffer;
  private nodeU: GPUBuffer;
  private nodeF: GPUBuffer;

  constructor(private device: GPUDevice, readonly lattice: Lattice) {
    const L = lattice;
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const upload = (data: ArrayBufferView, usage: number) => {
      const b = device.createBuffer({ size: Math.max(16, data.byteLength), usage, mappedAtCreation: true });
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      b.unmap();
      this.buffers.push(b);
      return b;
    };
    this.states = [upload(L.state, storage), upload(L.state, storage)];
    const nbr = upload(L.nbr, storage);
    this.nbr = nbr;
    const plastic = upload(L.plastic, storage);
    const nodeU = upload(L.nodeU, storage);
    this.nodeU = nodeU;
    const nodeF = upload(L.nodeF, storage);
    this.nodeF = nodeF;
    this.out = upload(L.out, storage);
    const mats = upload(L.mats, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.params = device.createBuffer({ size: this.paramData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.readState = device.createBuffer({ size: L.state.byteLength, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.readOut = device.createBuffer({ size: L.out.byteLength, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.buffers.push(this.params, this.readState, this.readOut);

    const ro = { type: "read-only-storage" } as const;
    const rw = { type: "storage" } as const;
    const C = GPUShaderStage.COMPUTE;
    const layout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: PARAMS_BYTES } },
        { binding: 1, visibility: C, buffer: { type: "uniform" } },
        { binding: 2, visibility: C, buffer: ro },
        { binding: 3, visibility: C, buffer: rw },
        { binding: 4, visibility: C, buffer: rw },
        { binding: 5, visibility: C, buffer: rw },
        { binding: 6, visibility: C, buffer: ro },
        { binding: 7, visibility: C, buffer: ro },
        { binding: 8, visibility: C, buffer: rw },
      ],
    });
    this.pipeline = device.createComputePipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: "step" },
    });
    const group = (a: GPUBuffer, b: GPUBuffer) =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: this.params, size: PARAMS_BYTES } },
          { binding: 1, resource: { buffer: mats } },
          { binding: 2, resource: { buffer: a } },
          { binding: 3, resource: { buffer: b } },
          { binding: 4, resource: { buffer: nbr } },
          { binding: 5, resource: { buffer: plastic } },
          { binding: 6, resource: { buffer: nodeU } },
          { binding: 7, resource: { buffer: nodeF } },
          { binding: 8, resource: { buffer: this.out } },
        ],
      });
    this.groups = [group(this.states[0], this.states[1]), group(this.states[1], this.states[0])];
  }

  /** Run one dispatch per params entry, then start a readback if none is in flight. */
  async run(steps: StepParams[]): Promise<void> {
    const count = Math.min(steps.length, MAX_STEPS_PER_BATCH);
    const f32 = new Float32Array(this.paramData);
    const u32 = new Uint32Array(this.paramData);
    for (let k = 0; k < count; k++) packParams(steps[k], this.lattice.n, f32, u32, (k * PARAM_STRIDE) / 4);
    this.device.queue.writeBuffer(this.params, 0, this.paramData, 0, count * PARAM_STRIDE);

    const enc = this.device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(this.pipeline);
    const groups = Math.ceil(this.lattice.n / 64);
    for (let k = 0; k < count; k++) {
      pass.setBindGroup(0, this.groups[this.parity], [k * PARAM_STRIDE]);
      pass.dispatchWorkgroups(groups);
      this.parity ^= 1;
    }
    pass.end();
    const read = !this.reading;
    if (read) {
      enc.copyBufferToBuffer(this.states[this.parity], 0, this.readState, 0, this.readState.size);
      enc.copyBufferToBuffer(this.out, 0, this.readOut, 0, this.readOut.size);
      this.reading = true;
    }
    this.device.queue.submit([enc.finish()]);
    if (!read) return;
    await Promise.all([this.readState.mapAsync(GPUMapMode.READ), this.readOut.mapAsync(GPUMapMode.READ)]);
    this.lattice.state.set(new Float32Array(this.readState.getMappedRange()));
    this.lattice.out.set(new Float32Array(this.readOut.getMappedRange()));
    this.readState.unmap();
    this.readOut.unmap();
    this.reading = false;
  }

  /** Uploads lattice.nodeU again (P11: the hot plate moves its heat tag up
   *  the bar as the bottom melts). Queued behind any batch in flight. */
  writeNodeU() {
    this.device.queue.writeBuffer(this.nodeU, 0, this.lattice.nodeU);
  }

  /** Uploads lattice.nodeF again (the bridge's cart: its weight rides on
   *  the gravity scale of the voxels under the wheel). */
  writeNodeF() {
    this.device.queue.writeBuffer(this.nodeF, 0, this.lattice.nodeF);
  }

  /** Copies the bond list back into the lattice (P11: finding the pieces
   *  that have broken free). Not done every batch: it is the largest buffer. */
  async readBonds(): Promise<void> {
    const size = this.lattice.nbr.byteLength;
    const read = this.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.nbr, 0, read, 0, size);
    this.device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    this.lattice.nbr.set(new Int32Array(read.getMappedRange()));
    read.unmap();
    read.destroy();
  }

  /** Uploads lattice.nbr again. Call readBonds first and cut in the copy
   *  it gives, or bonds the GPU has broken since would come back. */
  writeBonds() {
    this.device.queue.writeBuffer(this.nbr, 0, this.lattice.nbr);
  }

  destroy() {
    for (const b of this.buffers) b.destroy();
  }
}
