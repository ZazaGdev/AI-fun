import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';

export function buildTrolley(kit, { min, max }, { shelving }) {
  const [x0, z0] = [min[0], min[2]];
  const [x1, y1, z1] = max;
  for (const [a, out] of [[x0, -1], [x1 - 0.04, 1]]) {
    for (const z of [z0, z1 - 0.05]) kit.box('satin', a, a + 0.04, 0.1, y1, z, z + 0.05, ROOM.tintDeep, 0.012);
    kit.box('satin', a + 0.008, a + 0.032, 0.14, y1 - 0.12, z0 + 0.05, z1 - 0.05, ROOM.lacquer, 0.004);
    kit.box('satin', a, a + 0.04, y1 - 0.04, y1, z0 + 0.05, z1 - 0.05, ROOM.tintDeep, 0.012);
    kit.rod('metal', [a + 0.02 + out * 0.045, y1 - 0.06, z0 + 0.08], [a + 0.02 + out * 0.045, y1 - 0.06, z1 - 0.08], 0.012, PALETTE.grey, 8);
  }
  for (const y of [0.16, 0.6]) {
    kit.box('satin', x0 + 0.04, x1 - 0.04, y, y + 0.03, z0, z1, ROOM.lacquer, 0.006);
    for (const [front, out] of [[z1 - 0.02, 1], [z0 + 0.02, -1]]) shelving.row({ from: x0 + 0.05, to: x1 - 0.05, y: y + 0.03, front, out, most: 0.29 });
    kit.box('satin', x0 + 0.04, x1 - 0.04, y + 0.03, y + 0.36, (z0 + z1) / 2 - 0.006, (z0 + z1) / 2 + 0.006, ROOM.cool, 0);
  }
  kit.box('satin', x0 + 0.04, x1 - 0.04, y1 - 0.07, y1, z0, z1, ROOM.lacquer, 0.012);
  for (const x of [x0 + 0.08, x1 - 0.08]) {
    for (const z of [z0 + 0.06, z1 - 0.06]) {
      kit.rod('metal', [x, 0.05, z - 0.02], [x, 0.05, z + 0.02], 0.05, PALETTE.dark, 14);
      kit.box('metal', x - 0.015, x + 0.015, 0.05, 0.13, z - 0.028, z + 0.028, PALETTE.grey, 0.006);
    }
  }
}
