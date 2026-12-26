import { SphereGeometry } from 'three';
import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';

// Plain forms, each filling its box of the fight, so that no bullet stops in what looks like air.
const FORMS = {
  desk(kit, x0, x1, y1, z0, z1) {
    kit.box('paint', x0 + 0.05, x1 - 0.05, 0, 0.1, z0 + 0.05, z1 - 0.05, PALETTE.grey, 0.006);
    kit.box('satin', x0 + 0.02, x1 - 0.02, 0.1, y1 - 0.05, z0 + 0.02, z1 - 0.02, ROOM.lacquer, 0.02);
    kit.box('satin', x0 + 0.16, x1 - 0.16, 0.24, y1 - 0.2, z1 - 0.022, z1 - 0.006, ROOM.tint, 0.006);
    kit.box('satin', x0, x1, y1 - 0.05, y1, z0, z1, ROOM.stone, 0.016);
  },
  table(kit, x0, x1, y1, z0, z1) {
    kit.box('satin', x0, x1, y1 - 0.06, y1, z0, z1, ROOM.stone, 0.016);
    for (const x of [x0 + 0.04, x1 - 0.12]) kit.box('satin', x, x + 0.08, 0, y1 - 0.06, z0 + 0.04, z1 - 0.04, ROOM.lacquer, 0.016);
    kit.box('satin', x0 + 0.12, x1 - 0.12, 0.12, y1 - 0.06, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, ROOM.lacquer, 0.008);
  },
  cabinet(kit, x0, x1, y1, z0, z1) {
    kit.box('satin', x0, x1, 0.08, y1 - 0.04, z0 + 0.02, z1, ROOM.lacquer, 0.014);
    kit.box('paint', x0 + 0.04, x1 - 0.04, 0, 0.08, z0 + 0.06, z1 - 0.04, PALETTE.grey, 0.006);
    kit.box('satin', x0, x1, y1 - 0.04, y1, z0, z1, ROOM.stone, 0.012);
    const [wide, high] = [(x1 - x0 - 0.08) / 5, (y1 - 0.18) / 5];
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        const [a, y] = [x0 + 0.04 + i * wide, 0.11 + j * high];
        kit.box('satin', a + 0.008, a + wide - 0.008, y + 0.008, y + high - 0.008, z0, z0 + 0.025, ROOM.cool, 0.008);
        kit.box('metal', a + wide / 2 - 0.045, a + wide / 2 + 0.045, y + high * 0.55, y + high * 0.55 + 0.018, z0 - 0.012, z0, PALETTE.dark, 0.004);
      }
    }
  },
  trolley(kit, x0, x1, y1, z0, z1, shelving) {
    for (const x of [x0, x1 - 0.04]) kit.box('satin', x, x + 0.04, 0.1, y1, z0, z1, ROOM.tint, 0.012);
    for (const y of [0.16, 0.6]) {
      kit.box('satin', x0 + 0.04, x1 - 0.04, y, y + 0.03, z0, z1, ROOM.lacquer, 0.006);
      for (const [front, out] of [[z1 - 0.02, 1], [z0 + 0.02, -1]]) shelving.row({ from: x0 + 0.05, to: x1 - 0.05, y: y + 0.03, front, out, most: 0.29 });
      kit.box('satin', x0 + 0.04, x1 - 0.04, y + 0.03, y + 0.36, (z0 + z1) / 2 - 0.006, (z0 + z1) / 2 + 0.006, ROOM.cool, 0);
    }
    kit.box('satin', x0 + 0.04, x1 - 0.04, y1 - 0.07, y1, z0, z1, ROOM.lacquer, 0.012);
    for (const x of [x0 + 0.08, x1 - 0.08]) for (const z of [z0 + 0.06, z1 - 0.06]) kit.rod('metal', [x, 0.05, z - 0.02], [x, 0.05, z + 0.02], 0.05, PALETTE.dark, 14);
  },
  globe(kit, x0, x1, y1, z0, z1) {
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    kit.turned('satin', x, z, [[0, 0], [0.34, 0], [0.34, 0.04], [0.07, 0.09], [0.045, 0.46], [0.11, 0.5], [0, 0.52]], ROOM.lacquer, 24);
    const middle = y1 - 0.48;
    kit.put('satin', new SphereGeometry(0.49, 40, 28), '#c3d4ea', { position: [x, middle, z] });
    kit.turned('metal', x, z, [[0.492, middle - 0.012], [0.505, middle], [0.492, middle + 0.012]], PALETTE.grey, 48);
  },
};

export function buildFurniture(kit, shelving, level) {
  for (const { kind, min, max } of level.boxes) FORMS[kind]?.(kit, min[0], max[0], max[1], min[2], max[2], shelving);
}
