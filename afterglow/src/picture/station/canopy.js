import { PALETTE } from '../colours.js';

const ROOF = 4.2;
const BANDS = [[-4, -2.2], [-0.8, 0.8], [2.2, 4]];
const CROSS = [-9, -3, 3, 9];

export function buildCanopy(kit) {
  for (const z of [-2.2, 2.2]) {
    kit.box('paint', -13, 13, ROOF, ROOF + 0.05, z - 0.125, z + 0.125, PALETTE.white, 0.015);
    kit.box('paint', -13, 13, ROOF + 0.05, ROOF + 0.2, z - 0.04, z + 0.04, PALETTE.cool, 0.008);
    kit.box('paint', -13, 13, ROOF + 0.2, ROOF + 0.25, z - 0.125, z + 0.125, PALETTE.white, 0.015);
    for (let x = -12.5; x <= 12.5; x += 1) kit.box('paint', x - 0.012, x + 0.012, ROOF + 0.05, ROOF + 0.2, z - 0.12, z + 0.12, PALETTE.cool, 0.004);
  }
  for (const x of CROSS) {
    kit.box('paint', x - 0.12, x + 0.12, ROOF, ROOF + 0.05, -4, 4, PALETTE.white, 0.015);
    kit.box('paint', x - 0.04, x + 0.04, ROOF + 0.05, ROOF + 0.2, -4, 4, PALETTE.cool, 0.008);
  }

  for (const [from, to] of BANDS) {
    for (let x = -13; x < 12.9; x += 1.3) {
      kit.box('paint', x + 0.008, x + 1.292, ROOF + 0.27, ROOF + 0.35, from + 0.01, to - 0.01, PALETTE.wall, 0.012);
      kit.box('paint', x - 0.025, x + 0.025, ROOF + 0.215, ROOF + 0.29, from, to, PALETTE.white, 0.008);
    }
    for (const z of [from, to]) kit.box('paint', -13, 13, ROOF + 0.23, ROOF + 0.37, z - 0.04, z + 0.04, PALETTE.grey, 0.012);
    kit.box('paint', -13, 13, ROOF + 0.24, ROOF + 0.27, (from + to) / 2 - 0.02, (from + to) / 2 + 0.02, PALETTE.cool, 0.004);
  }
  for (let x = -11.7; x < 12; x += 2.6) {
    for (const [from, to] of [[-2.2, -0.8], [0.8, 2.2]]) kit.rod('metal', [x, ROOF + 0.3, from], [x, ROOF + 0.3, to], 0.018, PALETTE.grey, 6);
  }

  kit.box('paint', -13.05, 13.05, ROOF - 0.03, ROOF + 0.42, -4.08, -4.0, PALETTE.white, 0.02);
  kit.box('paint', -13.05, 13.05, ROOF + 0.06, ROOF + 0.15, -4.092, -4.075, PALETTE.tintDeep, 0.004);
  kit.box('metal', -13.1, 13.1, ROOF + 0.4, ROOF + 0.48, -4.14, -4.0, PALETTE.grey, 0.02);
  for (const x of [-12.9, 12.9]) kit.rod('metal', [x, ROOF + 0.4, -4.1], [x, 2.9, -4.1], 0.035, PALETTE.grey, 8);

  for (const x of CROSS) {
    for (const z of [-2.2, 2.2]) {
      for (const side of [-1, 1]) {
        kit.rod('paint', [x + side * 0.2, 3.62, z], [x + side * 0.78, ROOF + 0.02, z], 0.038, PALETTE.white, 8);
        kit.rod('paint', [x, 3.7, z + side * 0.2], [x, ROOF + 0.02, z + side * 0.66], 0.032, PALETTE.white, 8);
      }
    }
  }
}
