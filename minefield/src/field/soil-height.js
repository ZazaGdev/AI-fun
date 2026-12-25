import { createRandom } from '../rules/random.js';
import { CELL, COLUMNS, HALF, PIT, SOIL, SQUARES, centreOf, squareAt } from './layout.js';
import { fbm, hash, noise, smooth, wave } from './noise.js';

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

export function ridgeAt(x, z) {
  if (Math.abs(x) > PIT || Math.abs(z) > PIT) return 0;
  const d = gridDistance(x + wave(x * 11, z * 11, 82) * 0.012 + wave(x * 33, z * 33, 182) * 0.006, z + wave(x * 11 + 4, z * 11, 83) * 0.012 + wave(x * 33, z * 33, 183) * 0.006);
  const broken = smooth(0.2, 0.48, noise(x * 6.5, z * 6.5, 84));
  const uneven = (0.35 + 0.65 * noise(x * 15, z * 15, 186)) * (0.15 + 0.85 * broken) + 0.2 * wave(x * 45, z * 45, 184);
  return RIDGE * Math.exp(-((d / (0.022 + 0.018 * noise(x * 13, z * 13, 185))) ** 2)) * uneven;
}

export function soilHeight(x, z) {
  return SOIL + fbm(x * 3.1, z * 3.1, 85) * 0.008 + wave(x * 27, z * 27, 86) * 0.0022 + wave(x * 74, z * 74, 87) * 0.0012
    + Math.max(clods(x, z, 0.047, 0.55, 0.007, 0.02, 90), clods(x, z, 0.019, 0.62, 0.003, 0.009, 100))
    + spade(x, z) + ridgeAt(x, z);
}

export const dampAt = (x, z) => smooth(0.3, 0.72, noise(x * 1.6 + 11, z * 1.6, 88) * 0.65 + noise(x * 6, z * 6, 89) * 0.35);
