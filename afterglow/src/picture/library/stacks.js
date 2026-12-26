import { Group } from 'three';
import { createKit } from '../build.js';
import { PALETTE } from '../colours.js';
import { booksMesh, createShelving } from './books.js';
import { ROOM } from './colours.js';

const TIERS = [0.1, 0.46, 0.82, 1.18, 1.54, 1.9];
const DEPTH = 0.23;
const PANEL = 0.04;

// The side of a block, which makes the wall of an aisle. `face` is its x and `out` the way it looks.
function side(kit, shelving, { min, max }, face, out) {
  const [z0, z1] = [min[2] + PANEL, max[2] - PANEL];
  const inner = face - out * DEPTH;
  const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
  kit.box('paint', ...span(inner, inner - out * 0.02), 0.1, 2.46, z0, z1, ROOM.cool, 0);
  kit.box('paint', ...span(face - out * 0.03, inner), 0, 0.1, z0, z1, ROOM.shade, 0.006);
  for (const y of TIERS) {
    kit.box('satin', ...span(face, inner), y, y + 0.025, z0, z1, ROOM.lacquer, 0.005);
    shelving.row({ axis: 'z', from: z0 + 0.03, to: z1 - 0.03, y: y + 0.025, front: face - out * 0.012, out, most: 0.29 });
  }
  for (let i = 0; i <= 3; i++) {
    const z = z0 + ((z1 - z0 - 0.04) * i) / 3;
    kit.box('satin', ...span(face, inner), 0.1, 2.46, z, z + 0.04, ROOM.lacquer, 0.006);
  }
}

function block(box, i, count, materials) {
  const { min, max } = box;
  const kit = createKit();
  const shelving = createShelving(700 + i);
  const [x0, x1] = [min[0], max[0]];
  const [z0, z1] = [min[2], max[2]];
  if (i > 0) side(kit, shelving, box, x0, -1);
  if (i < count - 1) side(kit, shelving, box, x1, 1);
  const core = [i > 0 ? x0 + DEPTH + 0.02 : x0, i < count - 1 ? x1 - DEPTH - 0.02 : x1];
  kit.box('paint', ...core, 0.02, 2.44, z0 + PANEL, z1 - PANEL, ROOM.cool, 0);
  kit.box('satin', x0, x1, 2.46, max[1], z0, z1, ROOM.lacquer, 0.008);
  for (const [a, b, front] of [[z1 - PANEL, z1, 1], [z0, z0 + PANEL, -1]]) {
    kit.box('satin', x0 + 0.004, x1 - 0.004, 0.03, 2.47, a, b, ROOM.lacquer, 0.012);
    const skin = front > 0 ? [b - 0.002, b + 0.004] : [a - 0.004, a + 0.002];
    kit.box('satin', x0 + 0.16, x1 - 0.16, 1.62, 2.3, ...skin, ROOM.tint, 0.002);
    kit.box('paint', x0 + 0.16, x1 - 0.16, 0.1, 0.16, ...skin, ROOM.shade, 0.002);
    for (const x of [x0, x1 - 0.012]) kit.box('paint', x, x + 0.012, 0.01, 2.47, ...skin, PALETTE.black, 0.002);
  }
  const group = new Group();
  group.add(...kit.meshes(materials));
  const books = booksMesh(shelving.list);
  group.add(books);
  return group;
}

export function createStacks(level, materials) {
  const closed = level.moving(0);
  const group = new Group();
  const blocks = closed.map((box, i) => block(box, i, closed.length, materials));
  group.add(...blocks);
  return {
    group,
    update(fight, time) {
      const since = fight.turnAt !== null && time >= fight.turnAt ? time - fight.turnAt : 0;
      level.moving(since).forEach((box, i) => { blocks[i].position.x = box.min[0] - closed[i].min[0]; });
    },
  };
}

export function buildRails(kit) {
  for (const z of [-6.2, -4]) {
    for (const off of [-0.07, 0.07]) kit.box('metal', -9, 9, 0, 0.012, z + off - 0.018, z + off + 0.018, '#8d949e', 0.004);
    kit.box('paint', -9, 9, -0.004, 0.003, z - 0.052, z + 0.052, PALETTE.dark, 0);
  }
}
