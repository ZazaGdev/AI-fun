import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';

const WINDOW = { first: -7.875, apart: 2.25, count: 8, wide: 0.82, low: 0.55, high: 4.55 };
const PANEL = 1.5;

// The south wall with its windows. The glass lies where the wall of the fight does, so a bullet's dent sits on it.
function windows(kit, { min, max }) {
  const [z0, z1] = [min[2], max[2]];
  const top = max[1];
  let from = min[0];
  for (let i = 0; i < WINDOW.count; i++) {
    const middle = WINDOW.first + i * WINDOW.apart;
    const [a, b] = [middle - WINDOW.wide / 2, middle + WINDOW.wide / 2];
    kit.box('paint', from, a, 0, top, z0, z1, ROOM.wall, 0);
    kit.box('paint', a, b, 0, WINDOW.low, z0, z1, ROOM.wall, 0);
    kit.box('paint', a, b, WINDOW.high, top, z0, z1, ROOM.wall, 0);
    kit.box('satin', a - 0.02, b + 0.02, WINDOW.low - 0.04, WINDOW.low, z0 - 0.035, z0 + 0.12, ROOM.lacquer, 0.01);
    kit.box('pane', a, b, WINDOW.low, WINDOW.high, z0 + 0.01, z0 + 0.02, '#d6e6f2', 0);
    for (const x of [a, middle - 0.012, b - 0.024]) kit.box('metal', x, x + 0.024, WINDOW.low, WINDOW.high, z0, z0 + 0.03, PALETTE.grey, 0.004);
    for (const y of [WINDOW.low, 3.5, WINDOW.high - 0.024]) kit.box('metal', a, b, y, y + 0.024, z0, z0 + 0.03, PALETTE.grey, 0.004);
    from = b;
  }
  kit.box('paint', from, max[0], 0, top, z0, z1, ROOM.wall, 0);
}

// Cut into panels with fine grooves, or the long north face is one white sheet.
function panels(kit, { min, max }) {
  const count = Math.max(1, Math.round((max[0] - min[0]) / PANEL));
  const wide = (max[0] - min[0]) / count;
  kit.box('paint', min[0], max[0], min[1], max[1], min[2], max[2] - 0.012, ROOM.shade, 0);
  for (let i = 0; i < count; i++) {
    kit.box('paint', min[0] + i * wide + 0.004, min[0] + (i + 1) * wide - 0.004, min[1] + 0.004, max[1] - 0.004, max[2] - 0.03, max[2], ROOM.wall, 0.008);
  }
}

function doorway(kit, level, name) {
  const [x, z] = level.doors[name].inside;
  const side = Math.sign(x);
  const face = level.floor.maxX;
  const span = (a, b) => [Math.min(side * a, side * b), Math.max(side * a, side * b)];
  for (const way of [-1, 1]) {
    const at = z + way * 0.94;
    kit.box('metal', ...span(face - 0.04, face + 0.08), 0, 2.47, at - 0.05, at + 0.05, PALETTE.dark, 0.012);
  }
  kit.box('metal', ...span(face - 0.04, face + 0.08), 2.38, 2.47, z - 0.99, z + 0.99, PALETTE.dark, 0.012);
  // A plain sign over the door, a shape and no word.
  kit.box('satin', ...span(face - 0.025, face), 2.62, 3.02, z - 0.45, z + 0.45, ROOM.tintDeep, 0.01);
  for (let i = 0; i < 6; i++) {
    const wide = 0.3 * ((i + 0.5) / 6);
    kit.box('paint', ...span(face - 0.032, face - 0.025), 2.72 + i * 0.033, 2.753 + i * 0.033, z - wide / 2, z + wide / 2, ROOM.lacquer, 0);
  }
}

export function buildShell(kit, level) {
  for (const box of level.boxes) {
    const { kind, min, max } = box;
    if (kind === 'wall' && min[2] >= level.floor.maxZ) windows(kit, box);
    else if (kind === 'wall') kit.box('paint', min[0], max[0], min[1], max[1], min[2], max[2], ROOM.wall, 0);
    else if (kind === 'end') panels(kit, box);
    else if (kind === 'passage') kit.box('paint', min[0], max[0], min[1], max[1], min[2], max[2], ROOM.cool, 0.008);
    else if (kind === 'floor' && (min[0] >= level.floor.maxX || max[0] <= level.floor.minX)) kit.box('paint', min[0], max[0], min[1], max[1] - 0.002, min[2], max[2], ROOM.stone, 0);
  }
  for (const name of Object.keys(level.doors).filter((each) => !level.turn.doors.includes(each))) doorway(kit, level, name);
  // The skirting, within the 4 cm a wall's picture may stand out.
  const { minX, maxX, minZ, maxZ } = level.floor;
  kit.box('paint', minX, maxX, 0, 0.12, maxZ - 0.02, maxZ, ROOM.shade, 0.004);
  kit.box('paint', minX, maxX, 0, 0.12, minZ, minZ + 0.02, ROOM.shade, 0.004);
  for (const [name, door] of [['west', minX], ['east', maxX - 0.02]]) {
    const z = level.doors[name].inside[1];
    for (const [a, b] of [[minZ, z - 0.99], [z + 0.99, maxZ]]) kit.box('paint', door, door + 0.02, 0, 0.12, a, b, ROOM.shade, 0.004);
  }
}
