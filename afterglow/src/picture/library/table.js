import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';
import { lamp, openBook } from './desktop.js';

// Where the lamp and the open books lie on each table, from its west end: clear of the books of the fight.
const ON_TOP = [
  { lamp: 0.55, books: [[1.35, 0.18]] },
  { lamp: 0.5, books: [[1.95, -0.05]] },
];

// Pushed in, and all of it within the table's box: it is picture only. `back` is the way its back looks, along z.
function chair(kit, x, z, back) {
  const half = 0.2;
  kit.box('satin', x - 0.22, x + 0.22, 0.42, 0.465, z - half, z + half, ROOM.tint, 0.016);
  for (const dx of [-0.19, 0.19]) {
    for (const dz of [-half + 0.035, half - 0.035]) kit.rod('metal', [x + dx * 1.06, 0, z + dz * 1.06], [x + dx, 0.43, z + dz], 0.015, PALETTE.grey, 8);
    kit.rod('metal', [x + dx, 0.44, z + back * (half - 0.03)], [x + dx, 0.66, z + back * half], 0.014, PALETTE.grey, 8);
  }
  kit.box('satin', x - 0.22, x + 0.22, 0.57, 0.69, z + back * half - 0.015, z + back * half + 0.015, ROOM.tint, 0.012);
}

export function buildTable(kit, { min, max }, { nth }) {
  const [x0, z0] = [min[0], min[2]];
  const [x1, y1, z1] = max;
  kit.box('satin', x0, x1, y1 - 0.055, y1, z0, z1, ROOM.stone, 0.016);
  for (const x of [x0 + 0.04, x1 - 0.1]) kit.box('satin', x, x + 0.06, 0, y1 - 0.055, z0 + 0.04, z1 - 0.04, ROOM.lacquer, 0.016);
  kit.box('satin', x0 + 0.1, x1 - 0.1, 0.1, y1 - 0.055, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, ROOM.cool, 0.008);
  for (const x of [x0 + 0.7, x1 - 0.7]) {
    chair(kit, x, z0 + 0.25, -1);
    chair(kit, x, z1 - 0.25, 1);
  }
  const top = ON_TOP[nth % ON_TOP.length];
  const middle = (z0 + z1) / 2;
  lamp(kit, x0 + top.lamp, middle, y1);
  for (const [along, across] of top.books) openBook(kit, x0 + along, middle + across, y1);
}
