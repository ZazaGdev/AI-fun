export const SIZE = 1.24;
export const WRIST = [0, 0.055, 0.01];
export const ELBOW = [0, 0.34, 0.2];
export const SHOULDER = [0, 0.5, 0.6];
export const STUB = [0.02, 0.46, 0.98];

const TOE_X = [-0.073, -0.039, 0, 0.039, 0.072];
const TOE_AHEAD = [-0.004, 0.009, 0.012, 0.008, -0.004];
const TOE_SIZE = [0.86, 0.98, 1.03, 1, 0.94];

export const TOES = TOE_X.map((x, i) => {
  const ahead = TOE_AHEAD[i];
  const size = TOE_SIZE[i];
  return {
    size,
    knuckle: [x * 0.9, 0.05, -0.104 - ahead * 0.5],
    mid: [x * 1.01, 0.047, -0.14 - ahead],
    tip: [x * 1.08, 0.03, -0.167 - ahead],
    radii: [0.022 * size, 0.0205 * size, 0.0182 * size],
  };
});

export const PADS = [
  { at: [-0.002, 0.017, -0.089], half: [0.064, 0.017, 0.031] },
  ...TOES.map((t) => ({ at: [t.tip[0], 0.0165, t.tip[2] + 0.008], half: [t.radii[2] * 0.82, 0.0145, t.radii[2] * 1.05] })),
  { at: [0.028, 0.015, 0.004], half: [0.024, 0.014, 0.02] },
];

export const CLAW = { length: 0.068, bend: 0.068, wide: 0.0062, high: 0.0086, blunt: 0.002, lift: 0.36 };

export const clawRoot = (toe) => [toe.tip[0], toe.tip[1] + toe.radii[2] * 0.42, toe.tip[2] - toe.radii[2] * 0.48];

const sub = (p, a) => [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function smin(a, b, k) {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export function roundCone(p, a, b, ra, rb) {
  const bax = b[0] - a[0];
  const bay = b[1] - a[1];
  const baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = p[0] - a[0];
  const pay = p[1] - a[1];
  const paz = p[2] - a[2];
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const qx = pax * l2 - bax * y;
  const qy = pay * l2 - bay * y;
  const qz = paz * l2 - baz * y;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - ra;
}

export function ellipsoid(p, c, half) {
  const x = p[0] - c[0];
  const y = p[1] - c[1];
  const z = p[2] - c[2];
  const k0 = Math.hypot(x / half[0], y / half[1], z / half[2]);
  const k1 = Math.hypot(x / (half[0] * half[0]), y / (half[1] * half[1]), z / (half[2] * half[2]));
  return k1 < 1e-9 ? -Math.min(...half) : (k0 * (k0 - 1)) / k1;
}

export function segmentDistance(p, a, b) {
  const pa = sub(p, a);
  const ba = sub(b, a);
  const h = Math.min(1, Math.max(0, dot(pa, ba) / dot(ba, ba)));
  return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h);
}

function limb(p) {
  const squeezed = [p[0] * 1.06, p[1], p[2]];
  let d = roundCone(squeezed, ELBOW, WRIST, 0.074, 0.059);
  d = smin(d, ellipsoid(squeezed, [0.006, 0.25, 0.145], [0.072, 0.1, 0.078]), 0.05);
  d = smin(d, ellipsoid(p, [0.006, 0.33, 0.215], [0.076, 0.08, 0.08]), 0.045);
  d = smin(d, roundCone(p, ELBOW, SHOULDER, 0.072, 0.094), 0.05);
  return smin(d, roundCone(p, SHOULDER, STUB, 0.094, 0.11), 0.05);
}

export function toeDistance(p, toe) {
  const [ra, rb, rc] = toe.radii;
  return smin(roundCone(p, toe.knuckle, toe.mid, ra, rb), roundCone(p, toe.mid, toe.tip, rb, rc), 0.006);
}

export function padDistance(p) {
  let d = Infinity;
  for (const pad of PADS) d = Math.min(d, ellipsoid(p, pad.at, pad.half));
  return d;
}

export function pawDistance(p) {
  let hand = ellipsoid(p, [0.001, 0.047, -0.056], [0.092, 0.041, 0.076]);
  hand = smin(hand, ellipsoid(p, [0.03, 0.035, -0.022], [0.05, 0.033, 0.05]), 0.025);
  let toes = Infinity;
  for (const toe of TOES) {
    toes = smin(toes, toeDistance(p, toe), 0.0045);
    hand = smin(hand, roundCone(p, [toe.knuckle[0] * 0.45, 0.066, -0.03], toe.knuckle, 0.016, toe.radii[0] * 0.9), 0.012);
  }
  hand = smin(hand, toes, 0.014);
  let d = smin(limb(p), hand, 0.022);
  d = smin(d, padDistance(p), 0.005);
  return Math.max(d, 0.0015 - p[1]);
}
