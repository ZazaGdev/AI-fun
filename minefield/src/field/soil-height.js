import { createRandom } from '../rules/random.js';
import { CELL, COLUMNS, HALF, PIT, SOIL, SQUARES, centreOf, squareAt } from './layout.js';
import { clamp, fbm, hash, noise, smooth, wave } from './noise.js';

export const RIDGE = 0.026;

function clods(x, z, size, share, small, big, salt) {
  const cx = Math.floor(x / size);
  const cz = Math.floor(z / size);
  let best = 0;
  for (let i = cx - 1; i <= cx + 1; i++) {
    for (let j = cz - 1; j <= cz + 1; j++) {
      if (hash(i, j, salt) > share) continue;
      const dx = x - (i + hash(i, j, salt + 1)) * size;
      const dz = z - (j + hash(i, j, salt + 2)) * size;
      const radius = small + hash(i, j, salt + 3) ** 2 * (big - small);
      const lumpy = 1 + wave(x / radius * 1.6 + i, z / radius * 1.6 + j, salt + 4) * 0.45;
      const far = Math.hypot(dx, dz) / (radius * lumpy);
      const tall = 0.35 + 0.4 * hash(i, j, salt + 5);
      if (far < 1) best = Math.max(best, radius * tall * (1 + wave(x * 180, z * 180, salt + 6) * 0.22) * (1 - far * far));
    }
  }
  return best;
}

const marks = [];
{
  const random = createRandom(4200);
  for (let square = 0; square < SQUARES; square++) {
    const [x, z] = centreOf(square);
    const own = [];
    const turn = random() * Math.PI;
    for (let k = 0; k < 3; k++) {
      const angle = turn + (random() - 0.5) * 0.7;
      own.push({ x: x + (random() - 0.5) * 0.36, z: z + (random() - 0.5) * 0.36, ux: Math.cos(angle), uz: Math.sin(angle), half: 0.06 + random() * 0.1, depth: 0.007 + random() * 0.01 });
    }
    marks.push(own);
  }
}

function spade(x, z) {
  const square = squareAt(x, z);
  if (square < 0) return 0;
  let cut = 0;
  for (const mark of marks[square]) {
    const dx = x - mark.x;
    const dz = z - mark.z;
    const along = dx * mark.ux + dz * mark.uz;
    const across = dz * mark.ux - dx * mark.uz + wave(along * 13, mark.x * 50, 81) * 0.006;
    const ends = 1 - smooth(mark.half * 0.7, mark.half, Math.abs(along));
    if (across > 0 && across < 0.07) cut = Math.min(cut, -mark.depth * 0.75 * ends * (1 - across / 0.07) * smooth(0, 0.022, across));
  }
  return cut;
}

export function gridDistance(x, z) {
  const to = (v) => Math.abs(v + HALF - Math.min(COLUMNS, Math.max(0, Math.round((v + HALF) / CELL))) * CELL);
  return Math.min(to(x), to(z));
}

// Warped, so that the line between two squares wanders as earth does.
function ridgeLine(x, z) {
  return {
    d: gridDistance(x + wave(x * 11, z * 11, 82) * 0.012 + wave(x * 33, z * 33, 182) * 0.006, z + wave(x * 11 + 4, z * 11, 83) * 0.012 + wave(x * 33, z * 33, 183) * 0.006),
    broken: smooth(0.2, 0.48, noise(x * 6.5, z * 6.5, 84)),
    // Because an unbroken crest reads as grout between tiles.
    gone: smooth(0.6, 0.72, noise(x * 14, z * 14, 189)),
  };
}

export function ridgeAt(x, z) {
  if (Math.abs(x) > PIT || Math.abs(z) > PIT) return 0;
  const { d, broken, gone } = ridgeLine(x, z);
  const uneven = (0.55 + 0.45 * noise(x * 15, z * 15, 186)) * (0.45 + 0.55 * broken) * (1 - 0.65 * gone) + 0.2 * wave(x * 45, z * 45, 184);
  return RIDGE * Math.exp(-((d / (0.022 + 0.018 * noise(x * 13, z * 13, 185))) ** 2)) * uneven;
}

// What the earth looks like at a place: damp, dry (the lighter crest and clod tops), deep (the foot of the ridge and hollows)
// and the tone of its square. rise is the height above the ground about 2 cm around.
export function groundAt(x, z, rise) {
  const { d, broken, gone } = ridgeLine(x, z);
  const ragged = noise(x * 38, z * 38, 187);
  const lumps = noise(x * 90, z * 90, 188);
  const crest = 0.8 * smooth(0.042, 0.012, d + (ragged - 0.5) * 0.036) * (0.62 + 0.38 * broken) * (0.3 + 1.1 * ragged * lumps + 0.35 * lumps) * (1 - gone);
  const top = smooth(0.0015, 0.006, rise) * 0.55;
  const foot = 0.8 * smooth(0.026, 0.045, d) * smooth(0.092, 0.058, d + (lumps - 0.5) * 0.025) * (0.65 + 0.5 * ragged) * (1 - 0.6 * gone);
  const hollow = smooth(0.0005, 0.0042, -rise);
  const square = squareAt(x, z);
  return {
    damp: dampAt(x, z),
    dry: clamp(Math.max(crest, top), 0, 1),
    deep: clamp(Math.max(foot, hollow), 0, 1),
    tone: square < 0 ? 1 : 1 + (hash(square, 1, 191) - 0.5) * 0.15,
  };
}

export function riseAt(x, z, step = 0.023) {
  return soilHeight(x, z) - (soilHeight(x - step, z) + soilHeight(x + step, z) + soilHeight(x, z - step) + soilHeight(x, z + step)) / 4;
}

export function soilHeight(x, z) {
  return SOIL + fbm(x * 3.1, z * 3.1, 85) * 0.008 + wave(x * 27, z * 27, 86) * 0.0022 + wave(x * 74, z * 74, 87) * 0.0012
    + Math.max(clods(x, z, 0.047, 0.55, 0.007, 0.02, 90), clods(x, z, 0.019, 0.62, 0.003, 0.009, 100))
    + spade(x, z) + ridgeAt(x, z);
}

export const dampAt = (x, z) => smooth(0.3, 0.72, noise(x * 1.6 + 11, z * 1.6, 88) * 0.65 + noise(x * 6, z * 6, 89) * 0.35);
