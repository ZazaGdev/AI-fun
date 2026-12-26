import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';

// On the south face of the row one starts behind, in front of a bay that is full, or it would hang across a window.
const BAY = 2.5;
const HALF = 0.18;
const HIGH = 2.24;

// Flat against the books, as more than 4 cm out it would stand where bullets fly on.
export function buildLadder(kit, level) {
  const { at, from, chest, depth, bay } = level.shelves[0];
  const face = at + depth / 2;
  const x = from + BAY * bay;
  kit.rod('metal', [from + 0.08, HIGH - 0.02, face + 0.022], [from + chest.length * bay - 0.08, HIGH - 0.02, face + 0.022], 0.014, PALETTE.grey, 10);
  for (let i = 0; i <= chest.length; i += 2) {
    const post = Math.min(from + chest.length * bay - 0.03, from + i * bay + 0.03);
    kit.box('metal', post - 0.018, post + 0.018, HIGH - 0.045, HIGH + 0.005, face, face + 0.024, PALETTE.grey, 0.005);
  }
  for (const side of [-1, 1]) {
    const post = x + side * HALF;
    kit.box('satin', post - 0.016, post + 0.016, 0.05, HIGH + 0.04, face + 0.008, face + 0.038, ROOM.tintDeep, 0.008);
    kit.box('metal', post - 0.02, post + 0.02, HIGH - 0.005, HIGH + 0.05, face, face + 0.038, PALETTE.dark, 0.008);
    kit.rod('metal', [post - 0.02, 0.045, face + 0.022], [post + 0.02, 0.045, face + 0.022], 0.034, PALETTE.dark, 12);
  }
  for (let y = 0.26; y < HIGH - 0.1; y += 0.25) kit.box('satin', x - HALF, x + HALF, y, y + 0.032, face + 0.01, face + 0.036, ROOM.tintDeep, 0.006);
}
