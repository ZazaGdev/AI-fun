import { CLAW, ELBOW, SHOULDER, TOES, WRIST, clawRoot } from '../body/paw-shape.js';
import { clawCurve } from '../body/paw-mesh.js';
import { HAND, UPPER, FORE } from '../body/skeleton.js';
import { clamp, mix, noise2, randomFrom, smooth } from '../place/noise.js';

export const STRIDE = 32;
export const LONGEST = 0.075;

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
const noise3 = (p, size, seed) => noise2((p[0] + p[1] * 0.73) / size, (p[2] - p[1] * 0.61) / size, seed);

export const curveAt = (root, T0, bend, length, t) => add(add(root, T0, length * t), bend, length * t * t);

const claws = TOES.flatMap((toe) => Array.from({ length: 8 }, (_, i) => clawCurve(toe, (CLAW.length * i) / 14).at));

export function bareOfFur(p, pad) {
  if (pad > 0.25) return true;
  for (const c of claws) if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < CLAW.high * 0.95) return true;
  return false;
}

function parts(bones, weights) {
  let upper = 0;
  let fore = 0;
  let hand = 0;
  let toe = 0;
  for (let i = 0; i < 4; i++) {
    const b = bones[i];
    if (b === UPPER) upper += weights[i];
    else if (b === FORE) fore += weights[i];
    else if (b === HAND) hand += weights[i];
    else toe += weights[i];
  }
  return { upper, fore, hand, toe };
}

function tuftAt(p, n) {
  let near = 0;
  for (const toe of TOES) {
    const r = clawRoot(toe);
    const d = Math.hypot(p[0] - r[0], p[1] - r[1] - 0.004, p[2] - r[2] - 0.007);
    near = Math.max(near, 1 - smooth(0.008, 0.017, d));
  }
  const between = p[2] < -0.1 && Math.abs(n[0]) > 0.6 && p[1] > 0.02 ? 0.8 : 0;
  return { claw: near * (n[1] > -0.2 ? 1 : 0), between };
}

export function lengthAt(p, share, tuft) {
  const fore = mix(0.027, 0.042, smooth(0.07, 0.21, p[1]));
  let length = share.upper * 0.048 + share.fore * fore + share.hand * 0.023 + share.toe * 0.0145;
  length = mix(mix(length, 0.022, tuft.between), 0.013, tuft.claw);
  return length * mix(0.55, 1, smooth(0.006, 0.03, p[1]));
}

function flowAt(p, n, share, tuft) {
  const upper = unit([0, ELBOW[1] - SHOULDER[1], ELBOW[2] - SHOULDER[2]]);
  const fore = unit([0, WRIST[1] - ELBOW[1], WRIST[2] - ELBOW[2]]);
  let flow = [0, 0, 0];
  flow = add(flow, upper, share.upper);
  flow = add(flow, fore, share.fore);
  flow = add(flow, [0, -0.25, -1], share.hand);
  flow = add(flow, [0, -0.5, -1], share.toe + tuft.claw);
  flow[0] += n[0] * 0.22;
  flow[1] -= 0.28;
  let flat = add(flow, n, -dot(flow, n));
  if (Math.hypot(...flat) < 0.25) flat = add(flat, add([0, -1, 0], n, n[1]), 0.5);
  flat = unit(flat);
  const turn = (noise3(p, 0.04, 41) * 0.3 + noise3(p, 0.012, 42) * 0.22) * (1 - tuft.claw * 0.7);
  return unit(add(add([0, 0, 0], flat, Math.cos(turn)), cross(n, flat), Math.sin(turn)));
}

function areaTable(mesh) {
  const { positions: P, indices: I, pad } = mesh;
  const sums = new Float64Array(I.length / 3);
  let total = 0;
  for (let f = 0; f < sums.length; f++) {
    const [a, b, c] = [I[f * 3], I[f * 3 + 1], I[f * 3 + 2]];
    const at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const A = at(a);
    const area = Math.hypot(...cross(add(at(b), A, -1), add(at(c), A, -1))) / 2;
    const y = (at(a)[1] + at(b)[1] + at(c)[1]) / 3;
    const z = (at(a)[2] + at(b)[2] + at(c)[2]) / 3;
    let weight = z < -0.1 ? 2.3 : z < -0.03 ? 1.8 : y < 0.16 ? 1.3 : 1;
    if (z > 0.3) weight = 0.55;
    if (z > 0.6) weight = 0.2;
    if (y < 0.012) weight *= 0.25;
    if (pad[a] + pad[b] + pad[c] > 1.5) weight = 0;
    total += area * weight;
    sums[f] = total;
  }
  return { sums, total };
}

export function growRoots(mesh, count, seed, clumps = 1500) {
  const random = randomFrom(seed);
  const { sums, total } = areaTable(mesh);
  const { positions: P, normals: N, indices: I, bones: B, weights: W, pad } = mesh;
  const strands = [];
  while (strands.length < count) {
    const pick = random() * total;
    let lo = 0;
    let hi = sums.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sums[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    const ids = [I[lo * 3], I[lo * 3 + 1], I[lo * 3 + 2]];
    let u = random();
    let v = random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const share = [1 - u - v, u, v];
    const mixed = (data) => [0, 1, 2].map((x) => share[0] * data[ids[0] * 3 + x] + share[1] * data[ids[1] * 3 + x] + share[2] * data[ids[2] * 3 + x]);
    const root = mixed(P);
    const padHere = share[0] * pad[ids[0]] + share[1] * pad[ids[1]] + share[2] * pad[ids[2]];
    if (bareOfFur(root, padHere)) continue;
    const n = unit(mixed(N));
    const near = ids[share.indexOf(Math.max(...share))];
    const bones = [0, 1, 2, 3].map((i) => B[near * 4 + i]);
    const weights = [0, 1, 2, 3].map((i) => W[near * 4 + i]);
    const region = parts(bones, weights);
    const tuft = tuftAt(root, n);
    const guard = random() < 0.55;
    const uneven = 1 + 0.2 * noise3(root, 0.021, 51) + 0.12 * noise3(root, 0.008, 52);
    let length = lengthAt(root, region, tuft) * (0.75 + random() * 0.45) * uneven * 0.8;
    if (!guard) length *= 0.5 + random() * 0.1;
    else if (random() < 0.035) length *= 1.45;
    length = Math.min(LONGEST, length);
    const comb = flowAt(root, n, region, tuft);
    const lift = ((25 + random() * 11) * Math.PI) / 180 * (guard ? 1 : 1.4);
    const T0 = unit(add(add([0, 0, 0], comb, Math.cos(lift)), n, Math.sin(lift)));
    const jitter = [random() - 0.5, random() - 0.5, random() - 0.5];
    const stray = unit(add(T0, jitter, guard ? 0.28 : 0.9));
    const bend = add(add([0, 0, 0], comb, 0.55), n, -0.25);
    const patch = clamp(0.5 + noise3(root, 0.055, 61) * 0.8 + noise3(root, 0.022, 62) * 0.4, 0, 1);
    const dark = region.upper * 1.15 + region.fore * 1 + (region.hand + region.toe) * 0.78;
    strands.push({ root, n, comb, T0: stray, bend, length, guard, bones, weights, seed: random(), shade: 0.82 + random() * 0.36, patch, dark, phase: random() * 6.283 });
  }

  const cell = 0.02;
  const key = (p) => `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)},${Math.floor(p[2] / cell)}`;
  const grid = new Map();
  for (let i = 0; i < Math.min(clumps, count); i++) {
    const s = strands[i];
    const centre = { s, tip: curveAt(s.root, s.T0, s.bend, s.length * (s.guard ? 1 : 1.7), 1), pull: 0.42 + random() * 0.5 };
    const k = key(s.root);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(centre);
  }

  const data = new Float32Array(count * STRIDE);
  strands.forEach((s, i) => {
    const at = s.root.map((v) => Math.floor(v / cell));
    let best = null;
    let bestD = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (const c of grid.get(`${at[0] + dx},${at[1] + dy},${at[2] + dz}`) ?? []) {
            const d = Math.hypot(c.s.root[0] - s.root[0], c.s.root[1] - s.root[1], c.s.root[2] - s.root[2]);
            if (d < bestD && dot(c.s.n, s.n) > 0.3) {
              best = c;
              bestD = d;
            }
          }
        }
      }
    }
    let delta = [0, 0, 0];
    let pull = 0;
    if (best && bestD < 0.022) {
      const tip = curveAt(s.root, s.T0, s.bend, s.length, 1);
      delta = add(best.tip, tip, -1);
      const far = Math.hypot(...delta);
      const most = s.length * 0.75;
      if (far > most) delta = delta.map((v) => (v * most) / far);
      pull = best.pull * (s.guard ? 1 : 0.6);
    }
    data.set([
      ...s.root, s.length,
      ...s.n, s.seed,
      ...s.T0, s.guard ? 1 : 0,
      ...s.bend, s.shade,
      ...delta, pull,
      ...s.bones,
      ...s.weights,
      s.patch, s.dark, s.phase, 0,
    ], i * STRIDE);
  });
  return data;
}

export function mirroredRoots(data) {
  const out = data.slice();
  for (let i = 0; i < out.length; i += STRIDE) for (const k of [0, 4, 8, 12, 16]) out[i + k] *= -1;
  return out;
}
