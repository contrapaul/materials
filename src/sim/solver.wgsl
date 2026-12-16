// One lattice step on the GPU. Line for line the same as CpuSolver.step in
// cpu.ts: change both together. One thread per node; reads the old state,
// writes the node's new state, owns its own 18 bond slots.

struct Params {
  dt: f32, globalDamping: f32, bondDamping: f32, contactFactor: f32,
  gravity: vec4f,
  group1Vel: vec4f,
  group2Vel: vec4f,
  floorY: f32, platenY: f32, friction: f32, variation: f32,
  plasticVolume: f32, nodeCount: u32, squeeze: f32, heatDt: f32,
  tempA: f32, tempB: f32, envT: f32, envRate: f32,
  refT: f32, voxel: f32, pad0: f32, pad1: f32,
  sphere: vec4f,
};

const SLOT_COUNT = 18u;
const SLOTS = array<vec3f, 18>(
  vec3f(1, 0, 0), vec3f(-1, 0, 0), vec3f(0, 1, 0), vec3f(0, -1, 0), vec3f(0, 0, 1), vec3f(0, 0, -1),
  vec3f(1, 1, 0), vec3f(-1, -1, 0), vec3f(1, -1, 0), vec3f(-1, 1, 0),
  vec3f(1, 0, 1), vec3f(-1, 0, -1), vec3f(1, 0, -1), vec3f(-1, 0, 1),
  vec3f(0, 1, 1), vec3f(0, -1, -1), vec3f(0, 1, -1), vec3f(0, -1, 1),
);

@group(0) @binding(0) var<uniform> P: Params;
// Three vec4 per material: (kL, y0, hard, breakT), (yC, breakC, density, soften),
// (expansion, melt, conductivity, heat capacity).
@group(0) @binding(1) var<uniform> mats: array<vec4f, 192>;
// Three vec4 per node: (pos, damage), (vel, plastic volume pressure),
// (squeeze, temperature, spare, spare).
@group(0) @binding(2) var<storage, read> cur: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> nxt: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> nbr: array<i32>;
@group(0) @binding(5) var<storage, read_write> plastic: array<f32>;
// (material, group, initial bond count, heat tag)
@group(0) @binding(6) var<storage, read> nodeU: array<vec4u>;
// (1 / (inertial mass * h), true mass / (inertial mass * h), spare, spare)
@group(0) @binding(7) var<storage, read> nodeF: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> outF: array<vec4f>;

fn lowbias32(v: u32) -> u32 {
  var x = v;
  x = x ^ (x >> 16u);
  x = x * 0x7feb352du;
  x = x ^ (x >> 15u);
  x = x * 0x846ca68bu;
  return x ^ (x >> 16u);
}

fn bondNoise(i: u32, j: u32) -> f32 {
  let a = min(i, j);
  let b = max(i, j);
  return f32(lowbias32(a ^ lowbias32(b))) / 4294967296.0;
}

fn yieldBond(e: f32, p: f32, y0: f32, yC: f32, hard: f32) -> f32 {
  let ee = e - p;
  if (ee > y0 + hard * abs(p)) {
    let q = (e - y0) / (1.0 + hard);
    return select((e - y0) / (1.0 - hard), q, q >= 0.0);
  }
  if (ee < -(yC + hard * abs(p))) {
    let q = (e + yC) / (1.0 + hard);
    return select((e + yC) / (1.0 - hard), q, q <= 0.0);
  }
  return p;
}

@compute @workgroup_size(64)
fn step(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= P.nodeCount) { return; }
  let posI = cur[i * 3u];
  let velI = cur[i * 3u + 1u];
  let p = posI.xyz;
  let v = velI.xyz;
  let u = nodeU[i];
  let invM = nodeF[i].x;
  let mA = mats[u.x * 3u];
  let mB = mats[u.x * 3u + 1u];
  let mC = mats[u.x * 3u + 2u];
  var f = vec3f(0.0);
  var intact = 0u;
  var util = 0.0;
  var plSum = 0.0;
  var eMin = 0.0;
  let sqI = cur[i * 3u + 2u].x;
  let Ti = cur[i * 3u + 2u].y;
  var q = 0.0;
  var faces = 0u;

  for (var s = 0u; s < SLOT_COUNT; s++) {
    let k = i * SLOT_COUNT + s;
    let jj = nbr[k];
    if (jj < 0) { continue; }
    let j = u32(jj);
    let posJ = cur[j * 3u];
    let d = posJ.xyz - p;
    let len = length(d);
    let mj = nodeU[j].x;
    let jA = mats[mj * 3u];
    let jB = mats[mj * 3u + 1u];
    let jC = mats[mj * 3u + 2u];
    let Tj = cur[j * 3u + 2u].y;
    let Tb = 0.5 * (Ti + Tj);
    let rest = length(SLOTS[s]) * (1.0 + 0.5 * (mC.x + jC.x) * (Tb - P.refT));
    let melt = min(mC.y, jC.y);
    let warm = min(1.0, max(0.01, 1.0 - (Tb - P.refT) / (melt - P.refT)));
    let soften = max(mB.w, jB.w) * max(posI.w, posJ.w);
    let vr = (1.0 + P.variation * (2.0 * bondNoise(i, j) - 1.0)) * max(0.1, 1.0 - soften);
    // Between two materials the lower stress decides, see cpu.ts.
    let kL = min(mA.x, jA.x);
    let ri = mA.x / kL;
    let rj = jA.x / kL;
    let bT = min(mA.w * ri, jA.w * rj);
    let sq = P.squeeze * max(0.0, 0.5 * (sqI + cur[j * 3u + 2u].x) - bT);
    let breakT = (bT + sq) * vr;
    let breakC = min(mB.y * ri, jB.y * rj) * vr;
    let e = (len - rest) / rest;
    if (e > breakT || e < -breakC || Tb >= melt) {
      nbr[k] = -1;
      continue;
    }
    let y0 = min(mA.y * ri, jA.y * rj) * warm;
    let hard = min(mA.z, jA.z);
    let yC = min(mB.x * ri, jB.x * rj) * warm;
    let pl = yieldBond(e, plastic[k], y0, yC, hard);
    plastic[k] = pl;
    let ee = e - pl;
    let lim = select(yC, y0, ee >= 0.0) + hard * abs(pl);
    util = max(util, abs(ee) / lim);

    let n = d / len;
    let invMj = nodeF[j].x;
    let damp = P.bondDamping * 2.0 * sqrt(kL * 2.0 / (invM + invMj));
    let dv = dot(cur[j * 3u + 1u].xyz - v, n);
    let fm = kL * rest * (ee - P.plasticVolume * yC * 0.5 * (velI.w + cur[j * 3u + 1u].w)) + damp * dv;
    f += fm * n;
    plSum += 1.0 + pl;
    eMin = min(eMin, e);
    intact++;
    if (s < 6u) {
      q += (2.0 * mC.z * jC.z) / (mC.z + jC.z) * (Tj - Ti);
      faces++;
    }
  }

  var np: vec3f;
  var nv: vec3f;
  if (u.y > 0u) {
    nv = select(P.group2Vel.xyz, P.group1Vel.xyz, u.y == 1u);
    np = p + nv * P.dt;
    outF[i] = vec4f(f, util);
  } else {
    let kc = P.contactFactor * mA.x;
    let floorF = max(0.0, P.floorY - (p.y - 0.5)) * kc;
    let platenF = max(0.0, p.y + 0.5 - P.platenY) * kc;
    f.y += floorF - platenF;
    // The ball (P11): pushed out from its centre by the overlap.
    var ballF = 0.0;
    if (P.sphere.w > 0.0) {
      let e = p - P.sphere.xyz;
      let d = length(e);
      let pen = P.sphere.w + 0.5 - d;
      if (pen > 0.0 && d > 1e-6) {
        let fb = pen * kc;
        f += e * (fb / d);
        ballF = -fb * e.y / d;
      }
    }
    let gs = nodeF[i].y;
    nv = (v + (f * invM + P.gravity.xyz * gs) * P.dt) * (1.0 - P.globalDamping);
    if (floorF > 0.0 || platenF > 0.0 || ballF != 0.0) {
      nv.x *= 1.0 - P.friction;
      nv.z *= 1.0 - P.friction;
    }
    np = p + nv * P.dt;
    outF[i] = vec4f(platenF, floorF, ballF, util);
  }
  let damage = select(0.0, 1.0 - f32(intact) / f32(u.z), u.z > 0u);
  var press = 0.0;
  if (intact > 0u) {
    let m = plSum / f32(intact);
    press = max(0.0, 1.0 - m * m * m);
  }
  nxt[i * 3u] = vec4f(np, damage);
  nxt[i * 3u + 1u] = vec4f(nv, press);
  let hv = P.voxel;
  var T = Ti + P.heatDt * (q + f32(6u - faces) * P.envRate * hv * (P.envT - Ti)) / (mC.w * hv * hv);
  if (u.w == 1u) { T = P.tempA; }
  if (u.w == 2u) { T = P.tempB; }
  nxt[i * 3u + 2u] = vec4f(-eMin, T, 0.0, 0.0);
}
