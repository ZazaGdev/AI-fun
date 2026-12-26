import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';

export const CREAM = '#f6f1e2';
const INK = '#9aa3b2';

// A low lamp: white stem, tinted shade.
export function lamp(kit, x, z, top) {
  kit.turned('satin', x, z, [[0, top], [0.085, top], [0.08, top + 0.016], [0.012, top + 0.022], [0, top + 0.022]], ROOM.lacquer, 20);
  kit.rod('satin', [x, top + 0.01, z], [x, top + 0.23, z], 0.009, ROOM.lacquer, 8);
  kit.turned('satin', x, z, [[0.105, top + 0.19], [0.05, top + 0.275], [0, top + 0.282]], ROOM.tintDeep, 24);
  kit.turned('lamp', x, z, [[0, top + 0.195], [0.096, top + 0.195]], '#fbf7ea', 24);
}

// Never near black, or it would be taken for one of the books that can be thrown.
export function openBook(kit, x, z, top, cover = ROOM.tint) {
  kit.box('satin', x - 0.18, x + 0.18, top, top + 0.008, z - 0.125, z + 0.125, cover, 0.003);
  for (const side of [-1, 1]) {
    const middle = x + side * 0.083;
    kit.slab('paint', [middle, top + 0.019, z], [0.162, 0.018, 0.228], CREAM, [0, 0, side * -0.05], 0.006);
    for (let i = 0; i < 7; i++) {
      const long = i === 6 ? 0.06 : 0.11;
      kit.slab('paint', [middle - 0.055 + long / 2, top + 0.0292, z - 0.078 + i * 0.026], [long, 0.001, 0.005], INK, [0, 0, side * -0.05], 0);
    }
  }
}

// A shallow tray with cards standing in it.
export function cardTray(kit, x, z, top, seed) {
  const [w, d] = [0.24, 0.3];
  kit.box('paint', x - w / 2, x + w / 2, top, top + 0.008, z - d / 2, z + d / 2, PALETTE.grey, 0.003);
  for (const [a, b, c, e] of [[-w / 2, -w / 2 + 0.01, -d / 2, d / 2], [w / 2 - 0.01, w / 2, -d / 2, d / 2], [-w / 2, w / 2, -d / 2, -d / 2 + 0.01], [-w / 2, w / 2, d / 2 - 0.01, d / 2]]) {
    kit.box('satin', x + a, x + b, top, top + 0.045, z + c, z + e, ROOM.shade, 0.003);
  }
  for (let i = 0; i < 11; i++) {
    const at = z - d / 2 + 0.035 + i * 0.022;
    const high = 0.058 + ((i * 7 + seed) % 5) * 0.004;
    kit.slab('paint', [x, top + high / 2 + 0.006, at], [w - 0.04, high, 0.005], (i + seed) % 6 === 0 ? ROOM.tint : CREAM, [-0.22, 0, 0], 0);
  }
}
