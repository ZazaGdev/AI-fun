import { PALETTE } from '../colours.js';

export function buildColumns(kit, level) {
  for (const { min, max } of level.boxes.filter((box) => box.kind === 'column')) {
    const [x, z] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
    const square = (key, half, y0, y1, hex, bevel) => kit.box(key, x - half, x + half, y0, y1, z - half, z + half, hex, bevel);
    square('paint', 0.235, 0, 0.1, PALETTE.dark, 0.02);
    square('paint', 0.222, 0.1, 0.26, PALETTE.grey, 0.035);
    square('paint', 0.2, 0.26, 3.82, PALETTE.white, 0.06);
    square('metal', 0.217, 0.98, 1.02, PALETTE.dark, 0.008);
    square('metal', 0.217, 1.6, 1.64, PALETTE.dark, 0.008);
    for (let y = 1.028; y < 1.55; y += 0.19) square('satin', 0.213, y, y + 0.18, PALETTE.tint, 0.016);
    square('paint', 0.218, 3.82, 3.9, PALETTE.cool, 0.025);
    square('paint', 0.235, 3.9, 4.2, PALETTE.white, 0.05);
  }
}
