import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';
import { CREAM, cardTray } from './desktop.js';

export function buildCabinet(kit, { min, max }) {
  const [x0, z0] = [min[0], min[2]];
  const [x1, y1, z1] = max;
  kit.box('satin', x0, x1, 0.08, y1 - 0.04, z0 + 0.02, z1, ROOM.lacquer, 0.014);
  kit.box('paint', x0 + 0.04, x1 - 0.04, 0, 0.08, z0 + 0.06, z1 - 0.04, PALETTE.grey, 0.006);
  kit.box('satin', x0, x1, y1 - 0.04, y1, z0, z1, ROOM.stone, 0.012);
  const [wide, high] = [(x1 - x0 - 0.08) / 5, (y1 - 0.18) / 5];
  kit.box('paint', x0 + 0.035, x1 - 0.035, 0.105, y1 - 0.065, z0 + 0.012, z0 + 0.022, ROOM.shade, 0);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const [a, y] = [x0 + 0.04 + i * wide, 0.11 + j * high];
      const middle = a + wide / 2;
      kit.box('satin', a + 0.008, a + wide - 0.008, y + 0.008, y + high - 0.008, z0, z0 + 0.025, ROOM.cool, 0.008);
      kit.box('metal', middle - 0.05, middle + 0.05, y + high * 0.56, y + high * 0.82, z0 - 0.006, z0, PALETTE.grey, 0.003);
      kit.box('paint', middle - 0.04, middle + 0.04, y + high * 0.6, y + high * 0.78, z0 - 0.009, z0 - 0.006, CREAM, 0);
      kit.turned('metal', middle, z0 - 0.012, [[0, y + high * 0.3], [0.018, y + high * 0.33], [0, y + high * 0.42]], PALETTE.dark, 10);
    }
  }
  cardTray(kit, x0 + 0.45, (z0 + z1) / 2, y1, 3);
}
