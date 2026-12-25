import { CELL } from '../field/layout.js';
import { clamp, hash } from '../field/noise.js';
import { placeOf } from '../things/mine-pose.js';

export const THROWN = 0.25;
export const HIT_AT = 0.6;
export const RING_SPEED = 30;
export const OTHERS_FROM = 1.7;
export const LAST_BY = 5;
export const GAP = { widest: 0.5, narrowest: 0.15 };

function gapAfter(k, gaps, own) {
  const share = gaps <= 1 ? 0.3 : k / (gaps - 1);
  return clamp(0.46 - 0.29 * share + (own - 0.5) * 0.1, GAP.narrowest, GAP.widest);
}

export function blastsOf({ mines, hit, seed, start }) {
  const [hx, hz] = placeOf(seed, hit);
  const made = (square, at, torn, strength) => {
    const [x, z] = placeOf(seed, square);
    return { square, x, z, at: start + at, torn: start + torn, strength };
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
