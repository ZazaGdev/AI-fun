// Written as s along the body (snout +0.5) and x back from the snout, because the outline is measured from the snout and the spine from the middle.
import { mix, smooth } from '../place/noise.js';

export const PART = { skin: 0, mouth: 1, eye: 2, tooth: 3 };
export const HINGE = { s: 0.5 - 0.128, y: -0.024 };
export const BODY_END = 0.862;
export const MOUTH_CORNER = 0.118;
export const gillAt = (phi) => 0.198 + 0.042 * Math.sin(Math.min(Math.PI, phi * 1.06));

const TABLE = [
  [0.000, -0.002, -0.014, 0.004],
  [0.012, 0.013, -0.024, 0.013],
  [0.035, 0.028, -0.034, 0.025],
  [0.070, 0.045, -0.047, 0.038],
  [0.120, 0.066, -0.064, 0.048],
  [0.190, 0.096, -0.084, 0.055],
  [0.280, 0.134, -0.108, 0.065],
  [0.380, 0.140, -0.122, 0.069],
  [0.500, 0.116, -0.112, 0.062],
  [0.620, 0.085, -0.083, 0.047],
  [0.730, 0.055, -0.050, 0.030],
  [0.800, 0.040, -0.036, 0.018],
  [0.862, 0.045, -0.040, 0.009],
];

function between(x, column) {
  let i = 0;
  while (i < TABLE.length - 2 && x > TABLE[i + 1][0]) i++;
  const p = (k) => TABLE[Math.max(0, Math.min(TABLE.length - 1, k))];
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  const t = (x - b[0]) / (c[0] - b[0]);
  // Slopes over the true spacing, because an even spline kinks where the rows of the table crowd.
  const m1 = ((c[column] - a[column]) / (c[0] - a[0] || 1)) * (c[0] - b[0]);
  const m2 = ((d[column] - b[column]) / (d[0] - b[0] || 1)) * (c[0] - b[0]);
  const t2 = t * t;
  const t3 = t2 * t;
  return b[column] * (2 * t3 - 3 * t2 + 1) + m1 * (t3 - 2 * t2 + t) + c[column] * (3 * t2 - 2 * t3) + m2 * (t3 - t2);
}

const mouthLine = (x) => mix(-0.008, -0.026, smooth(0, MOUTH_CORNER, x)) + 0.004 * Math.sin((x / MOUTH_CORNER) * Math.PI);

export function section(x) {
  const top = between(x, 1);
  const low = between(x, 2);
  return { top, low, wide: between(x, 3), middle: (top + low) / 2, half: (top - low) / 2 };
}

export function surface(x, phi, side = 1) {
  const { wide, middle, half } = section(x);
  const c = Math.cos(phi);
  const gill = x - gillAt(phi);
  const cover = smooth(0.06, 0.012, Math.abs(gill + 0.012)) * (gill < 0 ? 0.07 : -0.035) * smooth(0.25, 0.7, phi) * smooth(3.05, 2.6, phi);
  const z = wide * Math.abs(Math.sin(phi)) ** 0.82 * (1 - 0.2 * Math.max(0, c) ** 2) * (1 + cover);
  return [0.5 - x, middle + half * c, side * z];
}

function kype(x, lower) {
  const tip = smooth(0.085, 0.0, x);
  return lower ? [tip * 0.0, tip * tip * 0.024] : [tip * 0.02, -tip * tip * 0.02];
}

const mouthPhi = (x) => {
  const { middle, half } = section(x);
  return Math.acos(Math.max(-0.95, Math.min(0.95, (mouthLine(x) - middle) / half)));
};

function ring(x, upper, lower) {
  const cut = mouthPhi(Math.min(x, MOUTH_CORNER + 0.02));
  const open = smooth(MOUTH_CORNER + 0.012, MOUTH_CORNER - 0.02, x);
  const jaw = 1 - smooth(0.1, 0.2, x);
  const half = [];
  const put = (phi, side, part, inward, weight, low) => {
    const [s, y, z] = surface(x, phi, side);
    const [ds, dy] = kype(x, low);
    half.push({ at: [s, y, z * (1 - inward)], phi, part, jaw: weight, kype: [ds, dy] });
  };
  for (let k = 0; k <= upper; k++) put((cut * k) / upper, 1, PART.skin, 0, 0, false);
  // Two points inside, one of each jaw, because otherwise the stretched skin between the lips shows as a pale stripe.
  const inside = open > 0.5 ? PART.mouth : PART.skin;
  put(cut, 1, inside, open * 0.6, 0, false);
  // A hair apart from the upper one, because welded together their normals cancel to a white glare.
  put(cut, 1, inside, open * 0.57, jaw, true);
  put(cut, 1, PART.skin, 0, jaw, true);
  for (let k = 1; k <= lower; k++) put(cut + ((Math.PI - cut) * k) / lower, 1, PART.skin, 0, jaw, true);
  return half;
}

function addPoint(out, at, skin, move) {
  out.position.push(...at);
  out.skin.push(...skin);
  out.move.push(...move);
  return out.position.length / 3 - 1;
}

function body(out, along, upper, lower) {
  const rings = [];
  for (let i = 1; i < along; i++) {
    const x = BODY_END * (i / along) ** 1.3;
    const half = ring(x, upper, lower);
    const around = [...half, ...half.slice(1, -1).reverse().map((p) => ({ ...p, at: [p.at[0], p.at[1], -p.at[2]], mirrored: true }))];
    let arc = 0;
    const arcs = half.map((p, k) => (arc += k ? Math.hypot(p.at[1] - half[k - 1].at[1], p.at[2] - half[k - 1].at[2]) : 0));
    const arcsAround = [...arcs, ...arcs.slice(1, -1).reverse().map((v) => -v)];
    rings.push(around.map((p, k) => addPoint(out, p.at, [x, arcsAround[k], p.phi, p.part], [p.jaw, p.kype[1], p.kype[0], 0])));
  }
  const n = rings[0].length;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < n; k++) {
      const [a, b, c, d] = [rings[i][k], rings[i][(k + 1) % n], rings[i + 1][k], rings[i + 1][(k + 1) % n]];
      out.index.push(a, c, b, b, c, d);
    }
  }
  const nose = section(0);
  const snout = addPoint(out, [0.502, nose.middle, 0], [0, 0, 1.2, PART.skin], [0.4, 0, 0.012, 0]);
  const end = section(BODY_END);
  const root = addPoint(out, [0.5 - BODY_END - 0.004, end.middle, 0], [BODY_END, 0, 1.5, PART.skin], [0, 0, 0, 0]);
  const last = rings[rings.length - 1];
  for (let k = 0; k < n; k++) {
    out.index.push(snout, rings[0][k], rings[0][(k + 1) % n]);
    out.index.push(root, last[(k + 1) % n], last[k]);
  }
}

export const EYE = { x: 0.074, y: 0.012, r: 0.0155 };

function eyeSide(phiY, x) {
  const { middle, half } = section(x);
  return surface(x, Math.acos(Math.max(-1, Math.min(1, (phiY - middle) / half))), 1)[2];
}

function eyes(out, rings, turns) {
  const out0 = eyeSide(EYE.y, EYE.x);
  for (const side of [-1, 1]) {
    const centre = [0.5 - EYE.x, EYE.y, side * (out0 - EYE.r * 0.42)];
    const first = out.position.length / 3;
    for (let i = 0; i <= rings; i++) {
      const polar = (i / rings) * 1.9;
      for (let k = 0; k < turns; k++) {
        const turn = (k / turns) * Math.PI * 2;
        const u = Math.sin(polar) * Math.cos(turn);
        const v = Math.sin(polar) * Math.sin(turn);
        const at = [centre[0] + EYE.r * u, centre[1] + EYE.r * v, centre[2] + side * EYE.r * Math.cos(polar) * 0.62];
        addPoint(out, at, [u / Math.sin(1.9), v, polar, PART.eye], [0, 0, 0, 0]);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let k = 0; k < turns; k++) {
        const a = first + i * turns + k;
        const b = first + i * turns + ((k + 1) % turns);
        if (side > 0) out.index.push(a, a + turns, b, b, a + turns, b + turns);
        else out.index.push(a, b, a + turns, b, b + turns, a + turns);
      }
    }
  }
}

function teeth(out, count) {
  for (const side of [-1, 1]) {
    for (const lower of [false, true]) {
      for (let i = 0; i < count; i++) {
        const x = 0.012 + (i / count) * 0.072 + (lower ? 0.005 : 0);
        const phi = mouthPhi(x);
        const [s, y, z] = surface(x, phi, side);
        const [ds, dy] = kype(x, lower);
        const long = (i < 2 ? 0.0095 : 0.0042) * (lower ? 1 : -1);
        const thick = 0.0017;
        const root = [[s - thick, y, z * 0.86], [s + thick, y, z * 0.86], [s, y, z * 0.86 - side * thick * 1.5]];
        const weight = lower ? 1 - smooth(0.1, 0.2, x) : 0;
        const move = [weight, dy, ds, 1];
        const at = root.map((p) => addPoint(out, p, [x, 0, long, PART.tooth], move));
        const tip = addPoint(out, [s - 0.001, y + long, z * 0.8], [x, 1, long, PART.tooth], move);
        for (let k = 0; k < 3; k++) out.index.push(at[k], at[(k + 1) % 3], tip);
      }
    }
  }
}

function normalsOf({ position, index }) {
  const normal = new Float32Array(position.length);
  // Welded by place, so that the two lips and the mirrored halves shade as one skin.
  const same = new Map();
  const key = (i) => `${position[i * 3].toFixed(5)},${position[i * 3 + 1].toFixed(5)},${position[i * 3 + 2].toFixed(5)}`;
  const welded = [];
  for (let i = 0; i < position.length / 3; i++) {
    const k = key(i);
    if (!same.has(k)) same.set(k, i);
    welded.push(same.get(k));
  }
  for (let f = 0; f < index.length; f += 3) {
    const [a, b, c] = [index[f], index[f + 1], index[f + 2]];
    const e = [0, 1, 2].map((i) => position[b * 3 + i] - position[a * 3 + i]);
    const g = [0, 1, 2].map((i) => position[c * 3 + i] - position[a * 3 + i]);
    const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
    for (const v of [a, b, c]) for (let i = 0; i < 3; i++) normal[welded[v] * 3 + i] += n[i];
  }
  const out = new Float32Array(position.length);
  for (let i = 0; i < position.length / 3; i++) {
    const w = welded[i] * 3;
    const long = Math.hypot(normal[w], normal[w + 1], normal[w + 2]) || 1;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = normal[w + c] / long;
  }
  return out;
}

export const finished = (out) => ({
  position: new Float32Array(out.position),
  normal: normalsOf(out),
  skin: new Float32Array(out.skin),
  move: new Float32Array(out.move),
  index: new Uint32Array(out.index),
});

export const LODS = {
  near: { along: 74, upper: 13, lower: 14, eye: [8, 18], teeth: 7 },
  far: { along: 24, upper: 5, lower: 6, eye: [3, 8], teeth: 0 },
};

export function buildBody(lod = LODS.near) {
  const out = { position: [], skin: [], move: [], index: [] };
  body(out, lod.along, lod.upper, lod.lower);
  const skinTriangles = out.index.length / 3;
  eyes(out, ...lod.eye);
  teeth(out, lod.teeth);
  return { ...finished(out), skinTriangles };
}
