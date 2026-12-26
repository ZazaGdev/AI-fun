import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';
import { cardTray, lamp, openBook } from './desktop.js';

function drawer(kit, x0, x1, y0, y1, face) {
  kit.box('satin', x0 + 0.01, x1 - 0.01, y0 + 0.01, y1 - 0.01, face - 0.02, face - 0.002, ROOM.lacquer, 0.008);
  const middle = (x0 + x1) / 2;
  kit.box('metal', middle - 0.09, middle + 0.09, y1 - 0.075, y1 - 0.052, face - 0.002, face + 0.016, PALETTE.grey, 0.006);
}

export function buildDesk(kit, { min, max }) {
  const [x0, z0] = [min[0], min[2]];
  const [x1, y1, z1] = max;
  kit.box('paint', x0 + 0.06, x1 - 0.06, 0, 0.1, z0 + 0.06, z1 - 0.06, PALETTE.grey, 0.006);
  kit.box('satin', x0 + 0.02, x1 - 0.02, 0.1, y1 - 0.09, z0 + 0.02, z1 - 0.025, ROOM.cool, 0.012);
  // The shadow gap under the counter.
  kit.box('paint', x0 + 0.05, x1 - 0.05, y1 - 0.09, y1 - 0.05, z0 + 0.05, z1 - 0.05, PALETTE.dark, 0);
  kit.box('satin', x0, x1, y1 - 0.05, y1, z0, z1, ROOM.stone, 0.016);
  for (const a of [x0 + 0.02, x0 + 0.66]) {
    for (let i = 0; i < 3; i++) drawer(kit, a, a + 0.62, 0.14 + i * 0.27, 0.41 + i * 0.27, z1);
  }
  const from = x0 + 1.34;
  const wide = (x1 - 0.04 - from) / 3;
  for (let i = 0; i < 3; i++) kit.box('satin', from + i * wide + 0.012, from + (i + 1) * wide - 0.012, 0.15, 0.93, z1 - 0.024, z1 - 0.006, ROOM.lacquer, 0.008);
  kit.box('satin', from + 0.012, x1 - 0.052, 0.74, 0.79, z1 - 0.008, z1, ROOM.tintDeep, 0.002);
  for (const x of [x0, x1 - 0.03]) kit.box('satin', x, x + 0.03, 0, y1 - 0.05, z0, z1, ROOM.lacquer, 0.01);

  lamp(kit, x0 + 0.3, (z0 + z1) / 2, y1);
  for (let i = 0; i < 3; i++) cardTray(kit, x0 + 0.78 + i * 0.29, z0 + 0.22, y1, i);
  openBook(kit, x0 + 1.95, z1 - 0.2, y1, ROOM.lacquer);
}
