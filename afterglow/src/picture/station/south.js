import { PALETTE } from '../colours.js';

// The sun is low in the south west, so what stands along this side is what draws the long stripes over the platform.
export const PIERS = Array.from({ length: 10 }, (_, i) => -10.62 + i * 2.36);
const PIER = 0.42;

export function buildSouth(kit) {
  kit.box('paint', -13, 13, 0, 0.09, 4.03, 4.25, PALETTE.dark, 0.006);
  kit.box('paint', -13, 13, 0.09, 0.93, 4.01, 4.25, PALETTE.white, 0.012);
  kit.box('satin', -13, 13, 0.54, 0.72, 3.992, 4.02, PALETTE.tint, 0.006);
  for (let x = -12.6; x < 13; x += 0.45) kit.box('paint', x - 0.004, x + 0.004, 0.54, 0.72, 3.989, 4.0, PALETTE.cool, 0.002);
  kit.box('paint', -13, 13, 0.93, 1.0, 3.97, 4.28, PALETTE.wall, 0.022);

  kit.box('glass', -13, 13, 1.02, 3.14, 4.105, 4.115, '#cfe6ee', 0);
  kit.box('metal', -13, 13, 3.14, 3.22, 4.06, 4.16, PALETTE.grey, 0.02);
  kit.box('metal', -13, 13, 1.0, 1.04, 4.07, 4.15, PALETTE.grey, 0.008);
  for (let x = -13; x < 13; x += 1.18) kit.box('metal', x - 0.022, x + 0.022, 1, 3.18, 4.07, 4.15, PALETTE.grey, 0.008);

  for (const x of PIERS) {
    kit.box('paint', x - PIER / 2 - 0.02, x + PIER / 2 + 0.02, 0, 0.24, 3.96, 4.27, PALETTE.dark, 0.018);
    kit.box('paint', x - PIER / 2, x + PIER / 2, 0.24, 4.3, 4.03, 4.27, PALETTE.white, 0.035);
    kit.box('satin', x - 0.11, x + 0.11, 1.2, 2.3, 4.012, 4.04, PALETTE.tint, 0.01);
    kit.box('paint', x - PIER / 2 - 0.04, x + PIER / 2 + 0.04, 4.18, 4.3, 3.98, 4.3, PALETTE.cool, 0.02);
  }
  for (let x = -12.86; x < 13; x += 0.295) {
    if (PIERS.some((pier) => Math.abs(pier - x) < PIER / 2 + 0.07)) continue;
    kit.box('paint', x - 0.042, x + 0.042, 3.3, 4.34, 4.07, 4.23, PALETTE.white, 0.012);
  }
  kit.box('paint', -13, 13, 3.22, 3.31, 4.05, 4.25, PALETTE.wall, 0.02);
  kit.box('paint', -13, 13, 4.33, 4.56, 4.0, 4.3, PALETTE.white, 0.03);
}
