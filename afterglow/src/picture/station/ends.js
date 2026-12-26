import { PALETTE } from '../colours.js';

function triangle(kit, key, x, y, z, size, down, hex, side) {
  for (let i = 0; i < 6; i++) {
    const wide = size * (down ? (i + 0.5) / 6 : 1 - (i + 0.5) / 6);
    const low = y - size / 2 + (size * i) / 6;
    kit.box(key, x - 0.004 * side, x + 0.004 * side, low, low + size / 6, z - wide / 2, z + wide / 2, hex, 0);
  }
}

export function buildEnds(kit) {
  for (const side of [-1, 1]) {
    const span = (a, b) => [Math.min(side * a, side * b), Math.max(side * a, side * b)];
    const block = (key, a, b, y0, y1, z0, z1, hex, bevel) => kit.box(key, ...span(a, b), y0, y1, z0, z1, hex, bevel);

    for (const [from, to] of [[-4, -0.9], [0.9, 4.25]]) {
      block('paint', 13.02, 13.3, 0, 4.2, from, to, PALETTE.wall, 0.01);
      const wide = (to - from) / 3;
      for (let i = 0; i < 3; i++) {
        const [z0, z1] = [from + i * wide + 0.006, from + (i + 1) * wide - 0.006];
        block('paint', 13, 13.04, 0.14, 1.04, z0, z1, PALETTE.white, 0.008);
        block('paint', 13, 13.04, 1.5, 2.46, z0, z1, PALETTE.white, 0.008);
        block('paint', 13, 13.04, 2.47, 3.3, z0, z1, PALETTE.white, 0.008);
        block('glass', 12.99, 13, 3.38, 4.02, z0 + 0.05, z1 - 0.05, '#bcd8e4', 0);
        block('screen', 13.01, 13.03, 3.36, 4.04, z0 + 0.03, z1 - 0.03, '#8fa9bd', 0.004);
        block('metal', 12.985, 13.01, 3.34, 3.38, z0 + 0.03, z1 - 0.03, PALETTE.grey, 0.004);
        block('metal', 12.985, 13.01, 4.02, 4.06, z0 + 0.03, z1 - 0.03, PALETTE.grey, 0.004);
      }
      block('paint', 12.985, 13.04, 0, 0.14, from, to, PALETTE.dark, 0.006);
      for (let z = from + 0.01; z < to - 0.2; z += 0.215) {
        for (let y = 1.055; y < 1.45; y += 0.215) block('satin', 12.99, 13.03, y, y + 0.2, z, Math.min(to, z + 0.2), PALETTE.tint, 0.008);
      }
    }
    block('paint', 13.02, 13.3, 2.4, 4.2, -0.9, 0.9, PALETTE.wall, 0.01);
    block('paint', 13, 13.04, 2.47, 3.3, -0.88, 0.88, PALETTE.white, 0.008);
    block('paint', 13, 13.04, 3.34, 4.06, -0.88, 0.88, PALETTE.white, 0.008);
    for (const z of [-0.94, 0.94]) block('metal', 12.96, 13.08, 0, 2.47, z - 0.05, z + 0.05, PALETTE.dark, 0.012);
    block('metal', 12.96, 13.08, 2.38, 2.47, -0.99, 0.99, PALETTE.dark, 0.012);

    block('paint', 12.95, 13.0, 2.62, 3.14, -0.56, 0.56, PALETTE.dark, 0.014);
    triangle(kit, 'paint', side * 12.944, 2.88, -0.27, 0.26, true, PALETTE.white, side);
    for (let i = 0; i < 4; i++) block('paint', 12.94, 12.95, 2.76 + i * 0.065, 2.79 + i * 0.065, 0.06 + i * 0.09, 0.4, PALETTE.white, 0.002);

    for (const z of [-1.05, 1.05]) {
      block('paint', 13.3, 14.6, -1.6, 2.4, z - 0.15, z + 0.15, PALETTE.wall, 0.012);
      block('satin', 13.3, 14.6, 1.05, 1.45, z - 0.155 * Math.sign(z), z, PALETTE.tint, 0.004);
      kit.rod('metal', [side * 13.2, 0.95, z * 0.78], [side * 14.1, 0.95, z * 0.78], 0.022, PALETTE.grey);
      kit.rod('metal', [side * 14.1, 0.95, z * 0.78], [side * 14.6, 0.55, z * 0.78], 0.022, PALETTE.grey);
    }
    block('paint', 14.6, 14.9, -1.6, 2.4, -1.2, 1.2, PALETTE.wall, 0.012);
    block('screen', 14.585, 14.6, 1.2, 2.1, -0.6, 0.6, '#a9c6da', 0.004);
    block('metal', 14.57, 14.6, 1.62, 1.66, -0.62, 0.62, PALETTE.grey, 0.004);
    block('metal', 14.57, 14.6, 1.2, 2.1, -0.02, 0.02, PALETTE.grey, 0.004);
    block('paint', 13, 14.15, -1.6, -0.004, -0.9, 0.9, PALETTE.cool, 0.006);
    for (let i = 0; i < 4; i++) {
      block('paint', 14.15 + i * 0.11, 14.28 + i * 0.11, -1.6, -0.16 * (i + 1), -0.9, 0.9, PALETTE.cool, 0.008);
      block('paint', 14.15 + i * 0.11, 14.19 + i * 0.11, -0.16 * (i + 1), -0.16 * (i + 1) + 0.012, -0.9, 0.9, PALETTE.dark, 0.003);
    }
    block('paint', 13, 15.05, 2.4, 2.62, -1.35, 1.35, PALETTE.cool, 0.03);
    block('paint', 13, 13.4, 4.2, 4.56, -4.1, 4.3, PALETTE.white, 0.03);
  }
}
