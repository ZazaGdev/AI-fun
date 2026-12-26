export const SIZE = 1.55;
export const WRIST = [0, 0.055, 0.01];
export const FORE_METRES = 0.49;
export const UPPER_METRES = 0.45;
export const FORE_AXIS = [0, 0.47, 0.883];
const back = (metres) => WRIST.map((v, i) => v + (FORE_AXIS[i] * metres) / SIZE);
export const ELBOW = back(FORE_METRES);
export const SHOULDER = back(FORE_METRES + UPPER_METRES);

const TOE_X = [-0.078, -0.041, 0, 0.041, 0.077];
const TOE_AHEAD = [-0.01, 0.003, 0.008, 0.003, -0.011];
const TOE_SIZE = [0.9, 0.98, 1.02, 1, 0.94];

export const TOES = TOE_X.map((x, i) => {
  const ahead = TOE_AHEAD[i];
  const size = TOE_SIZE[i];
  return {
    size,
    knuckle: [x * 0.92, 0.046, -0.088 - ahead * 0.5],
    mid: [x * 0.99, 0.041, -0.112 - ahead],
    tip: [x * 1.02, 0.033, -0.132 - ahead],
    radii: [0.026 * size, 0.0245 * size, 0.022 * size],
  };
});

export const GAPS = TOE_X.slice(1).map((x, i) => (x + TOE_X[i]) / 2);

export const PADS = [
  { at: [-0.002, 0.017, -0.074], half: [0.072, 0.017, 0.033] },
  ...TOES.map((t) => ({ at: [t.tip[0], 0.0165, t.tip[2] + 0.008], half: [t.radii[2] * 0.82, 0.0145, t.radii[2]] })),
  { at: [0.028, 0.015, 0.004], half: [0.024, 0.014, 0.02] },
];

// It turns down late (`late` above 1), because a claw that bends at once is hidden from the eyes behind its own toes.
export const CLAW = { length: 0.125, lift: 0.26, turn: 1.6, late: 1.7, wide: 0.0078, high: 0.012, blunt: 0.0014 };

// Set well back in the toe, so that the hair hides where the claw begins.
export const clawRoot = (toe) => [toe.tip[0], toe.tip[1] + toe.radii[2] * 0.62, toe.tip[2] + toe.radii[2] * 0.15];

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

// Squeezed before measuring, so that the leg is wider than deep, as a bear's is.
function limb(p) {
  const squeezed = [p[0] * 0.56, p[1], p[2]];
  const fore = roundCone(squeezed, ELBOW, [WRIST[0], 0.047, WRIST[2]], 0.044, 0.0415);
  const muscle = ellipsoid(squeezed, [0.002, 0.128, 0.162], [0.044, 0.044, 0.09]);
  const upper = roundCone(squeezed, SHOULDER, ELBOW, 0.038, 0.044);
  return smin(smin(fore, muscle, 0.05), upper, 0.02);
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
  let hand = ellipsoid(p, [0, 0.038, -0.056], [0.108, 0.041, 0.08]);
  hand = smin(hand, ellipsoid(p, [0.01, 0.036, -0.012], [0.088, 0.039, 0.052]), 0.025);
  let toes = Infinity;
  for (const toe of TOES) toes = smin(toes, toeDistance(p, toe), 0.009);
  hand = smin(hand, toes, 0.016);
  // Shallow furrows are all that tells a bear's toes apart from above.
  for (const x of GAPS) hand = -smin(-hand, roundCone(p, [x * 0.86, 0.088, -0.062], [x * 1.04, 0.043, -0.166], 0.0055, 0.0095), 0.01);
  let d = smin(limb(p), hand, 0.03);
  d = smin(d, padDistance(p), 0.005);
  return Math.max(d, 0.0015 - p[1]);
}
