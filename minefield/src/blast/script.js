import { CELL } from '../field/layout.js';
import { clamp, hash } from '../field/noise.js';
import { createRandom } from '../rules/random.js';
import { placeOf } from '../things/mine-pose.js';

export const THROWN = 0.25;
export const HIT_AT = 0.6;
export const RING_SPEED = 30;
export const OTHERS_FROM = 1.7;
export const LAST_BY = 5;
export const GAP = { widest: 0.5, narrowest: 0.15 };
// So that the last burst is seen before there is anything to read.
export const SAID_AFTER = 0.8;

export const stillGoing = (blasts, now) => blasts.length > 0 && now < blasts[blasts.length - 1].at + SAID_AFTER;

export const GRAVITY = 9.8;
const DEG = Math.PI / 180;

export const apexOf = (vy, drag) => vy / drag - (GRAVITY / drag ** 2) * Math.log1p((drag * vy) / GRAVITY);

export function dragFor(vy, reach) {
  let low = 0.01;
  let high = 30;
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (apexOf(vy, middle) > reach) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export function fingersOf(seed, square) {
  const random = createRandom(Math.imul(seed | 0, 2654435761) ^ (square * 977 + 41));
  const count = 7 + Math.floor(random() * 5);
  const base = random() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const heading = base + ((i + (random() - 0.5) * 0.9) * Math.PI * 2) / count;
    const lean = (8 + random() * 27) * DEG;
    const width = 0.06 + random() * 0.1;
    const speed = 7 + random() * 4;
    const rise = speed * Math.cos(lean);
    // Because no drag lets a finger go higher than it would without air.
    const reach = Math.min(1.7 + random() * 2.3, (0.92 * rise * rise) / (2 * GRAVITY));
    return { heading, lean, width, speed, drag: dragFor(rise, reach), reach };
  });
}

function gapAfter(k, gaps, own) {
  const share = gaps <= 1 ? 0.3 : k / (gaps - 1);
  return clamp(0.46 - 0.29 * share + (own - 0.5) * 0.1, GAP.narrowest, GAP.widest);
}

export function blastsOf({ mines, hit, seed, start }) {
  const [hx, hz] = placeOf(seed, hit);
  const made = (square, at, torn, strength) => {
    const [x, z] = placeOf(seed, square);
    return { square, x, z, at: start + at, torn: start + torn, strength, fingers: fingersOf(seed, square) };
  };
  const farOf = (square) => {
    const [x, z] = placeOf(seed, square);
    return Math.hypot(x - hx, z - hz);
  };
  const others = mines.filter((square) => square !== hit)
    .map((square) => ({ square, far: farOf(square), key: farOf(square) / CELL + (hash(seed, square, 111) - 0.5) * 1.2 }))
    .sort((a, b) => a.key - b.key || a.square - b.square);
  let time = OTHERS_FROM;
  const rest = others.map(({ square, far }, k) => {
    const blast = made(square, time, HIT_AT + far / RING_SPEED, 0.8 + 0.2 * hash(seed, square, 112));
    time += gapAfter(k, others.length - 1, hash(seed, square, 113));
    return blast;
  });
  return [made(hit, HIT_AT, THROWN, 1), ...rest];
}
