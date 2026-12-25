import { createRandom } from '../rules/random.js';
import { clamp, noise, smooth, wave } from '../field/noise.js';
import { SIGN } from './sign-pose.js';

// Baked at loading for a dozen plates, because this much noise in the shader would be worked out again for every point of every sign in every picture.
export const WEAR_TEXELS = 384;
export const CHIP_REACH = 0.006;
export const LEVELS = [0.04, 0.1, 0.18, 0.24, 0.3, 0.36, 0.42, 0.5, 0.58, 0.68, 0.86, 1];
export const SCREWS = [[0, 0.133], [0, -0.133]];

const HALF = SIGN.wide / 2;
const PITCH = SIGN.wide / WEAR_TEXELS;
const GROWN = SIGN.wide / 0.25;

const edgeDistance = (x, y) => {
  const inner = HALF - SIGN.corner;
  const dx = Math.abs(x) - inner;
  const dy = Math.abs(y) - inner;
  return SIGN.corner - Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - Math.min(Math.max(dx, dy), 0);
};

function eachNear(x, y, reach, visit) {
  const column = (v) => (v + HALF) / PITCH - 0.5;
  const low = (v) => Math.max(0, Math.floor(column(v - reach)));
  const high = (v) => Math.min(WEAR_TEXELS - 1, Math.ceil(column(v + reach)));
  for (let j = low(y); j <= high(y); j++) {
    for (let i = low(x); i <= high(x); i++) visit(j * WEAR_TEXELS + i, -HALF + (i + 0.5) * PITCH, -HALF + (j + 0.5) * PITCH);
  }
}

// Because enamel breaks where it is struck or strained, and an even scatter of chips reads as spots of paint.
function placeOfChip(random) {
  const at = random();
  if (at < 0.3) {
    const corner = () => (random() < 0.5 ? -1 : 1) * (HALF - random() ** 2 * 0.03);
    return [corner(), corner()];
  }
  if (at < 0.82) {
    const along = (random() - 0.5) * SIGN.wide;
    const out = (random() < 0.5 ? -1 : 1) * (HALF - random() ** 3 * 0.014);
    return random() < 0.5 ? [along, out] : [out, along];
  }
  if (at < 0.93) {
    const [x, y] = SCREWS[random() < 0.5 ? 0 : 1];
    const angle = random() * Math.PI * 2;
    return [x + Math.cos(angle) * 0.009, y + Math.sin(angle) * 0.009];
  }
  return [(random() - 0.5) * SIGN.wide * 0.9, (random() - 0.5) * SIGN.wide * 0.9];
}

function chipsAndRuns(level, salt, random, chip, run) {
  const chips = [];
  const count = Math.round(3 + level * 34);
  for (let k = 0; k < count; k++) {
    const [x, y] = placeOfChip(random);
    const radius = 0.0012 + random() ** 3 * (0.002 + level * 0.0095);
    chips.push({ x, y, radius });
  }
  for (const [x, y] of SCREWS) chips.push({ x, y, radius: 0.0068 + level * random() * 0.004 });
  for (const { x, y, radius } of chips) {
    eachNear(x, y, radius * 2, (at, px, py) => {
      const ragged = 1 + wave(px * 260 + salt, py * 260, 301) * 0.5 + wave(px * 750, py * 750 + salt, 302) * 0.28;
      const stretched = Math.hypot((px - x) * (1 + wave(x * 90, y * 90, 303) * 0.35), py - y);
      chip[at] = Math.max(chip[at], radius * ragged - stretched);
    });
  }
  for (const { x, y, radius } of chips) {
    if (radius < 0.0045 || random() > 0.25 + level * 0.75) continue;
    const long = 0.018 + random() * random() * 0.1;
    const thick = 0.0012 + random() * 0.0028;
    const strength = 0.35 + random() * 0.6;
    eachNear(x, y - long / 2, long / 2 + 0.006, (at, px, py) => {
      const along = (y - radius * 0.6 - py) / long;
      if (along < 0 || along > 1) return;
      const across = Math.abs(px - x - wave(py * 140, salt, 304) * 0.0022);
      const body = smooth(thick * (1.3 - along * 0.6), thick * 0.2, across) * (1 - along) ** 1.3;
      run[at] = Math.max(run[at], body * strength * (0.65 + 0.35 * noise(px * 700, py * 180, 305)));
    });
  }
}

function soil(level, salt, random, dirt) {
  eachNear(0, 0, HALF, (at, x, y) => {
    const low = smooth(-0.035 * GROWN, -0.128 * GROWN, y + wave(x * 40, salt, 306) * 0.018 + wave(x * 13, salt, 316) * 0.012);
    const dusty = low * (0.45 + 0.75 * noise(x * 55 + salt, y * 55, 307)) * (0.4 + 0.9 * noise(x * 420, y * 420 + salt, 308));
    dirt[at] = Math.max(dirt[at], dusty * (0.7 + level * 0.3));
  });
  for (let k = 0; k < 260; k++) {
    const x = (random() - 0.5) * SIGN.wide;
    const y = -HALF + random() ** 2.2 * 0.11 * GROWN;
    const radius = 0.0005 + random() ** 4 * 0.0055;
    const thick = 0.55 + random() * 0.45;
    eachNear(x, y, radius * 1.6, (at, px, py) => {
      const far = Math.hypot(px - x, (py - y) * 0.8) / (radius * (1 + wave(px * 900, py * 900, 309) * 0.4));
      if (far < 1) dirt[at] = Math.max(dirt[at], thick * smooth(1, 0.6, far));
    });
  }
}

function scratches(level, salt, random, marks) {
  eachNear(0, 0, HALF, (at, x, y) => {
    const dull = smooth(0.42, 0.78, noise(x * 26 + salt, y * 26, 310) * 0.7 + noise(x * 110, y * 110 + salt, 311) * 0.3);
    marks[at] = dull * (0.3 + level * 0.3);
  });
  for (let k = 0; k < 18 + level * 40; k++) {
    const x = (random() - 0.5) * SIGN.wide;
    const y = (random() - 0.5) * SIGN.wide;
    const angle = random() * Math.PI;
    const half = 0.004 + random() ** 2 * 0.028;
    const deep = 0.3 + random() * 0.7;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    eachNear(x, y, half + 0.001, (at, px, py) => {
      const along = (px - x) * ux + (py - y) * uy;
      const across = Math.abs((py - y) * ux - (px - x) * uy + wave(along * 90, k, 312) * 0.0007);
      if (Math.abs(along) < half) marks[at] = Math.max(marks[at], deep * smooth(0.00065, 0.0002, across) * (1 - (along / half) ** 4));
    });
  }
}

export function bakeWear() {
  const size = WEAR_TEXELS * WEAR_TEXELS;
  const data = new Uint8Array(size * 4 * LEVELS.length);
  const chip = new Float32Array(size);
  const dirt = new Float32Array(size);
  const run = new Float32Array(size);
  const marks = new Float32Array(size);
  LEVELS.forEach((level, k) => {
    const salt = 13.7 * (k + 1);
    const random = createRandom(5200 + k);
    eachNear(0, 0, HALF, (at, x, y) => {
      // A rim worn through here and there, more on a bad plate.
      const worn = smooth(0.34, 0.82, noise(x * 38 + salt, y * 38, 313));
      const ragged = 0.55 + noise(x * 190, y * 190 + salt, 314) + wave(x * 700, y * 700, 315) * 0.35;
      chip[at] = worn * ragged * (0.0012 + level * 0.0062) - edgeDistance(x, y) - 0.0004;
    });
    dirt.fill(0);
    run.fill(0);
    chipsAndRuns(level, salt, random, chip, run);
    soil(level, salt, random, dirt);
    scratches(level, salt, random, marks);
    for (let at = 0; at < size; at++) {
      const to = (k * size + at) * 4;
      data[to] = Math.round(255 * clamp(0.5 + chip[at] / (2 * CHIP_REACH), 0, 1));
      data[to + 1] = Math.round(255 * clamp(dirt[at], 0, 1));
      data[to + 2] = Math.round(255 * clamp(run[at], 0, 1));
      data[to + 3] = Math.round(255 * clamp(marks[at], 0, 1));
    }
  });
  return data;
}
