import { noise2, smooth } from './noise.js';
import { LENGTH, placeBeside } from './path.js';
import { BED, WATER } from './river-shape.js';

// Where the bear sets its forepaws to fish: washed over, so that hand and claws stay above the water.
export const PAW_STONES = [-1, 1].map((side) => {
  const at = placeBeside(LENGTH + 1.11, side * 0.28);
  return { x: at.x, z: at.z, wide: 0.19, long: 0.23, top: WATER - 0.008, turn: side * -0.12, seed: side + 3 };
});

export function stoneReach(stone, x, z) {
  const dx = x - stone.x;
  const dz = z - stone.z;
  const c = Math.cos(stone.turn);
  const s = Math.sin(stone.turn);
  const a = (dx * c - dz * s) / stone.wide;
  const b = (dx * s + dz * c) / stone.long;
  const turn = Math.atan2(b, a);
  return Math.hypot(a, b) * (1 + noise2(Math.cos(turn) * 2.2 + stone.seed, Math.sin(turn) * 2.2, 67) * 0.16);
}

export function stoneHeight(stone, x, z) {
  const r = stoneReach(stone, x, z);
  const flat = stone.top - 0.008 * r * r + noise2(x * 24, z * 24, 68) * 0.003 + noise2(x * 8, z * 8, 69) * 0.004;
  return flat - smooth(0.82, 1.25, r) * (stone.top - BED + 0.07);
}

export function footing(x, z, ground) {
  let y = ground;
  for (const stone of PAW_STONES) {
    if (stoneReach(stone, x, z) < 1.1) y = Math.max(y, stoneHeight(stone, x, z));
  }
  return y;
}
