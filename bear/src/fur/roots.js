import { CLAW, ELBOW, FORE_AXIS, GAPS, SHOULDER, TOES, WRIST, clawRoot } from '../body/paw-shape.js';
import { clawCurve } from '../body/paw-mesh.js';
import { HAND, FORE, UPPER } from '../body/skeleton.js';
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

const claws = TOES.flatMap((toe) => Array.from({ length: 8 }, (_, i) => clawCurve(toe, CLAW.length * (0.3 + i / 14)).at));

export function bareOfFur(p, pad) {
  if (pad > 0.25) return true;
  for (const c of claws) if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < CLAW.high * 0.95) return true;
  return false;
}

function parts(bones, weights) {
  let fore = 0;
  let hand = 0;
  let toe = 0;
  for (let i = 0; i < 4; i++) {
    const b = bones[i];
    if (b === FORE || b === UPPER) fore += weights[i];
    else if (b === HAND) hand += weights[i];
    else toe += weights[i];
  }
  return { fore, hand, toe };
}

const alongArm = (p) => (p[1] - WRIST[1]) * FORE_AXIS[1] + (p[2] - WRIST[2]) * FORE_AXIS[2];
const ELBOW_ALONG = alongArm(ELBOW);
const SHOULDER_ALONG = alongArm(SHOULDER);

function tuftAt(p, n) {
  let near = 0;
  for (const toe of TOES) {
    const r = clawRoot(toe);
    const d = Math.hypot(p[0] - r[0], p[1] - r[1] - 0.008, p[2] - r[2] - 0.012);
    near = Math.max(near, 1 - smooth(0.01, 0.022, d));
  }
  let furrow = 0;
  if (p[2] < -0.066 && n[1] > 0.1) for (const x of GAPS) furrow = Math.max(furrow, 1 - smooth(0.006, 0.015, Math.abs(p[0] - x)));
  return { claw: near * (n[1] > -0.2 ? 1 : 0), between: furrow };
}

export function lengthAt(p, n, share, tuft) {
  const up = alongArm(p);
  // Longest round the wrist, so that it hangs over the paw and hides where leg and paw meet.
  // Short on top, where long hair would stand between the eyes and the paw.
  const fore = mix(0.034, 0.028, smooth(0.08, 0.2, up)) * mix(1, 0.62, smooth(0.1, 0.8, n[1]) * smooth(0.02, 0.07, up));
  let length = share.fore * fore + share.hand * mix(0.022, 0.03, smooth(-0.07, 0.0, p[2])) + share.toe * 0.019;
  length = mix(mix(length, length * 0.36, tuft.between), 0.026, tuft.claw);
  return length * mix(0.55, 1, smooth(0.006, 0.03, p[1]));
}

function flowAt(p, n, share, tuft) {
  const fore = unit([0, WRIST[1] - ELBOW[1], WRIST[2] - ELBOW[2]]);
  let flow = [0, 0, 0];
  flow = add(flow, fore, share.fore);
  flow = add(flow, [0, -0.25, -1], share.hand);
  flow = add(flow, [0, -0.6, -1], share.toe + tuft.claw);
  flow[0] += n[0] * 0.22;
  flow[1] -= 0.28;
  let flat = add(flow, n, -dot(flow, n));
  if (Math.hypot(...flat) < 0.25) flat = add(flat, add([0, -1, 0], n, n[1]), 0.5);
  flat = unit(flat);
  const turn = (noise3(p, 0.04, 41) * 0.55 + noise3(p, 0.012, 42) * 0.4) * (1 - tuft.claw * 0.7);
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
    let weight = z < -0.09 ? 2.2 : z < -0.02 ? 1.8 : z < 0.14 ? 1.3 : 1;
    // Thinned towards the shoulder, which is never in the picture.
    const up = alongArm(at(a));
    if (up > ELBOW_ALONG - 0.06) weight *= mix(0.75, 0.06, smooth(ELBOW_ALONG - 0.06, mix(ELBOW_ALONG, SHOULDER_ALONG, 0.6), up));
    if (y < 0.012) weight *= 0.25;
    if (pad[a] + pad[b] + pad[c] > 1.5) weight = 0;
    total += area * weight;
    sums[f] = total;
  }
  return { sums, total };
}

// Three sizes mixed and a third loose, because one size of clump reads as scales or feathers.
const CLUMPS = [
  { centres: 260, reach: 0.028, share: 0.14 },
  { centres: 1100, reach: 0.015, share: 0.24 },
  { centres: 4200, reach: 0.008, share: 0.27 },
];
const CELL = 0.028;
const NONE = [];

const keyOf = (x, y, z) => ((x + 64) * 128 + y + 64) * 128 + z + 64;

const gridOf = (strands, from, count) => {
  const grid = new Map();
  for (let i = from; i < Math.min(from + count, strands.length); i++) {
    const s = strands[i];
    const tip = curveAt(s.root, s.T0, s.bend, s.length * (s.guard ? 1 : 1.7), 1);
    const key = keyOf(...s.root.map((v) => Math.floor(v / CELL)));
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push({ s, tip });
  }
  return grid;
};

const nearest = (grid, s, reach) => {
  const at = s.root.map((v) => Math.floor(v / CELL));
  let best = null;
  let bestD = reach;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const c of grid.get(keyOf(at[0] + dx, at[1] + dy, at[2] + dz)) ?? NONE) {
          const d = Math.hypot(c.s.root[0] - s.root[0], c.s.root[1] - s.root[1], c.s.root[2] - s.root[2]);
          if (d < bestD && dot(c.s.n, s.n) > 0.3) {
            best = c;
            bestD = d;
          }
        }
      }
    }
  }
  return best;
};

export function growRoots(mesh, count, seed) {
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
    let length = lengthAt(root, n, region, tuft) * (0.62 + random() * 0.72) * uneven * 0.82;
    if (!guard) length *= 0.5 + random() * 0.1;
    else if (random() < 0.05) length *= 1.45;
    length = Math.min(LONGEST, length);
    const comb = flowAt(root, n, region, tuft);
    const sleek = 1 - 0.3 * (region.hand + region.toe);
    const lift = ((22 + random() * 16) * sleek * Math.PI) / 180 * (guard ? 1 : 1.5);
    let T0 = unit(add(add([0, 0, 0], comb, Math.cos(lift)), n, Math.sin(lift)));
    if (random() < 0.09) {
      const cross0 = unit(cross(n, comb));
      const turn = (random() - 0.5) * 2.2;
      T0 = unit(add(add([0, 0, 0], T0, Math.cos(turn)), cross0, Math.sin(turn)));
    }
    const jitter = [random() - 0.5, random() - 0.5, random() - 0.5];
    const stray = unit(add(T0, jitter, guard ? (region.fore > 0.5 ? 0.62 : 0.34) : 0.9));
    const bend = add(add([0, 0, 0], comb, 0.55), n, -0.25);
    const patch = clamp(0.5 + noise3(root, 0.055, 61) * 0.8 + noise3(root, 0.022, 62) * 0.4, 0, 1);
    // Faded out before the leg, because grey patches there read as a husky.
    const grey = smooth(0.0, 0.5, noise3(root, 0.045, 77) + noise3(root, 0.016, 78) * 0.5) * (1 - smooth(-0.05, 0.01, root[2]));
    // Darkened by where it grows and not by its bone, so that leg and paw meet without a step.
    // About 10 cm from paw brown to leg brown, because a shorter way shows as a line.
    const down = smooth(-0.03, 0.075, root[2] + noise3(root, 0.014, 79) * 0.03);
    const dark = mix(0.48, 1, down) * (1 - tuft.between * 0.6);
    strands.push({ root, n, comb, T0: stray, bend, length, guard, bones, weights, seed: random(), shade: 0.8 + random() * 0.4, patch, grey, dark, phase: random() * 6.283 });
  }

  let first = 0;
  const layers = CLUMPS.map((layer) => {
    const grid = gridOf(strands, first, layer.centres);
    first += layer.centres;
    return { ...layer, grid };
  });

  const data = new Float32Array(count * STRIDE);
  strands.forEach((s, i) => {
    let which = random();
    const layer = layers.find((l) => (which -= l.share) < 0);
    const best = layer && nearest(layer.grid, s, layer.reach);
    let delta = [0, 0, 0];
    let pull = 0;
    if (best) {
      const tip = curveAt(s.root, s.T0, s.bend, s.length, 1);
      delta = add(best.tip, tip, -1);
      const far = Math.hypot(...delta);
      const most = s.length * 0.8;
      if (far > most) delta = delta.map((v) => (v * most) / far);
      pull = mix(0.08, 0.35, smooth(-0.45, 0.45, noise3(s.root, 0.033, 91))) * (s.guard ? 1 : 0.6);
    }
    data.set([
      ...s.root, s.length,
      ...s.n, s.seed,
      ...s.T0, s.guard ? 1 : 0,
      ...s.bend, s.shade,
      ...delta, pull,
      ...s.bones,
      ...s.weights,
      s.patch, s.dark, s.phase, s.grey,
    ], i * STRIDE);
  });
  return data;
}

export function mirroredRoots(data) {
  const out = data.slice();
  for (let i = 0; i < out.length; i += STRIDE) for (const k of [0, 4, 8, 12, 16]) out[i + k] *= -1;
  return out;
}
