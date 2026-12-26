import { ROOM } from './colours.js';
import { labelHolder, shapeSign } from './labels.js';

// As in the fight: the tiers below 1.12 are one solid box, and there the books stand on these boards.
const LOW = [0.1, 0.45, 0.8];
const BOARD = 0.03;
const INSET = 0.015;

export function buildShelves(kit, shelving, level) {
  for (const { kind, min, max } of level.boxes) {
    // Boards and uprights of the upper tiers are boxes of the fight, drawn where it has them.
    if (kind === 'shelf') kit.box('satin', min[0], max[0], min[1], max[1], min[2], max[2], ROOM.lacquer, 0.006);
    if (kind !== 'books') continue;
    const tiers = min[1] === 0 ? LOW.map((y) => y + BOARD) : [min[1]];
    for (const y of tiers) {
      for (const [front, out] of [[max[2] - INSET, 1], [min[2] + INSET, -1]]) {
        shelving.row({ from: min[0] + 0.03, to: max[0] - 0.03, y, front, out, most: y > 1.8 ? 0.27 : 0.265 });
      }
    }
  }
  level.shelves.forEach(({ at, from, chest, depth, bay }, row) => {
    const to = from + chest.length * bay;
    const [north, south] = [at - depth / 2, at + depth / 2];
    kit.box('paint', from + 0.02, to - 0.02, 0, 0.1, north + 0.03, south - 0.03, ROOM.shade, 0.006);
    for (const y of LOW) kit.box('satin', from, to, y, y + BOARD, north, south, ROOM.lacquer, 0.005);
    // Or one would see through where no bullet gets through.
    kit.box('paint', from, to, 0.1, 1.12, at - 0.008, at + 0.008, ROOM.cool, 0);
    for (let i = 1; i < chest.length; i++) kit.box('satin', from + i * bay - 0.025, from + i * bay + 0.025, 0.1, 1.12, north, south, ROOM.lacquer, 0.006);
    for (const [a, b] of [[from, from + 0.05], [to - 0.05, to]]) kit.box('satin', a - 0.004, b + 0.004, 0, 2.3, north - 0.012, south + 0.012, ROOM.tint, 0.012);
    // Not on an end that stands against a wall.
    for (const [face, out] of [[from - 0.004, -1], [to + 0.004, 1]]) {
      if (face < level.floor.minX + 0.05 || face > level.floor.maxX - 0.05) continue;
      labelHolder(kit, 'x', face, out, at, 1.56, 0.24, 0.13);
      shapeSign(kit, row, face, out, at, 1.3, 0.13);
    }
  });
}
