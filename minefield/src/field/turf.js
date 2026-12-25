import { createRandom } from '../rules/random.js';
import { SQUARES, centreOf } from './layout.js';
import { clamp, mix, noise, smooth } from './noise.js';
import { HALF_SOD } from './sod-shape.js';

// Linear colours, taken from photographs of mown and of wild grass in evening sun.
const OLIVE = [0.094, 0.115, 0.034];
const FRESH = [0.13, 0.175, 0.03];
const DEEP = [0.042, 0.074, 0.026];
const YELLOW = [0.2, 0.19, 0.038];
const STRAW = [0.38, 0.28, 0.115];
const DEAD = [0.2, 0.13, 0.06];

const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const scaled = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// Patches of 0.8 to 2 m in the field's own space, so that they run on over the cuts as they did before the turf was cut.
export function turfAt(x, z) {
  return {
    dry: smooth(0.4, 0.72, noise(x * 0.85 + 3, z * 0.85 - 8, 73) * 0.78 + noise(x * 2.4, z * 2.4, 173) * 0.22),
    rich: noise(x * 1.05, z * 1.05, 71) * 0.72 + noise(x * 4.9, z * 4.9, 72) * 0.28,
    tall: smooth(0.2, 0.8, noise(x * 1.2 + 5, z * 1.2, 74)),
    light: 0.78 + 0.44 * smooth(0.2, 0.8, noise(x * 0.7 - 4, z * 0.7 + 9, 75)),
    thin: noise(x * 13, z * 13, 174) * 0.7 + noise(x * 29, z * 29, 175) * 0.3,
  };
}

function choose(count, seed, taken) {
  const random = createRandom(seed);
  const found = [];
  while (found.length < count) {
    const square = Math.floor(random() * SQUARES);
    if (found.includes(square) || taken.includes(square)) continue;
    found.push(square);
  }
  return found;
}

const DRY = choose(4, 71, []);
const BARE = choose(2, 72, DRY);

// x and z are in the sod's own space and not the field's, so that a mark stays on its sod when it flies.
export function ownMarks(square, x, z) {
  let dry = 0;
  let bare = 0;
  if (DRY.includes(square)) {
    const random = createRandom(400 + square);
    const angle = random() * Math.PI * 2;
    const across = x * Math.cos(angle) + z * Math.sin(angle) + (noise(x * 14, z * 14, 176) - 0.5) * 0.16;
    dry = smooth(-0.05, 0.07, across) * 0.85;
  }
  if (BARE.includes(square)) {
    const random = createRandom(500 + square);
    const cx = (random() - 0.5) * HALF_SOD;
    const cz = (random() - 0.5) * HALF_SOD;
    const far = Math.hypot(x - cx, z - cz) + (noise(x * 25, z * 25, 177) - 0.5) * 0.09;
    bare = 1 - smooth(0.045, 0.085, far);
  }
  return { dry, bare };
}

export function turfOfSquare(square, x, z) {
  const [cx, cz] = centreOf(square);
  const turf = turfAt(cx + x, cz + z);
  const marks = ownMarks(square, x, z);
  return { ...turf, dry: clamp(turf.dry + marks.dry, 0, 1), bare: marks.bare, sod: 0.91 + 0.18 * createRandom(800 + square)() };
}

export function grassColour(turf, random, straw = 1 / 6) {
  if (random() < straw * (0.2 + turf.dry * 2.6)) return scaled(blend(STRAW, DEAD, random()), (0.7 + random() * 0.55) * turf.light);
  let colour = blend(DEEP, OLIVE, smooth(0.28, 0.48, turf.rich));
  colour = blend(colour, FRESH, smooth(0.5, 0.72, turf.rich) * (0.4 + 0.6 * random()));
  colour = blend(colour, YELLOW, turf.dry * (0.25 + 0.75 * random()));
  return scaled(colour, (0.75 + random() * 0.5) * turf.light);
}
