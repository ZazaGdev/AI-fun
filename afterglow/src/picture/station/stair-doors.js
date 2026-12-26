import { Group } from 'three';
import { BOTS } from '../../sim/feel.js';
import { createKit } from '../build.js';
import { PALETTE } from '../colours.js';
import { soft } from '../pose.js';

export const LEAVES = { opens: 0.22, stays: 1, closes: 0.5 };
const CLEAR = 0.3;
const WIDE = 0.9;
const BACK = 0.1;
const FRONT = 0.055;

const clamp = (x) => Math.min(1, Math.max(0, x));
const stairsOf = (level) => Object.keys(level.doors).filter((name) => !level.turn.doors.includes(name));

// Worked out from the events and world time alone, so that a replay moves the leaves the same way.
export function openingOf(level, history, name, time) {
  const [x] = level.doors[name].inside;
  let open = 0;
  for (const coming of history.comings) {
    if (coming.door !== name || time < coming.time) continue;
    const through = coming.time + (Math.abs(x) - level.floor.maxX + CLEAR) / BOTS.speed;
    const inTheWay = history.falls.some((fall) => fall.bot === coming.bot && fall.time < through);
    const shut = inTheWay ? 0 : soft(clamp((time - through - LEAVES.stays) / LEAVES.closes));
    open = Math.max(open, soft(clamp((time - coming.time) / LEAVES.opens)) * (1 - shut));
  }
  return open;
}

function leaf(kit, face, side, way) {
  const box = (key, depth0, depth1, z0, z1, y0, y1, hex, bevel) => {
    const [a, b] = [side * (face + depth0), side * (face + depth1)].sort((p, q) => p - q);
    const [c, d] = [way * z0, way * z1].sort((p, q) => p - q);
    kit.box(key, a, b, y0, y1, c, d, hex, bevel);
  };
  box('satin', FRONT, BACK, 0, WIDE + 0.01, -0.01, 2.42, PALETTE.dark, 0.008);
  // Not to be seen through, or a bot would pop up behind a leaf that is still shut.
  box('screen', FRONT - 0.006, FRONT, 0.13, 0.31, 1.08, 1.92, '#7f95a8', 0.002);
  for (const [z0, z1, y0, y1] of [[0.11, 0.33, 1.05, 1.08], [0.11, 0.33, 1.92, 1.95], [0.11, 0.13, 1.08, 1.92], [0.31, 0.33, 1.08, 1.92]]) {
    box('metal', FRONT - 0.014, FRONT, z0, z1, y0, y1, PALETTE.grey, 0.004);
  }
  box('paint', FRONT - 0.008, FRONT, 0, 0.022, 0, 2.38, PALETTE.black, 0.003);
  box('metal', FRONT - 0.008, FRONT, 0.06, WIDE - 0.06, 0.08, 0.34, '#6b727c', 0.004);
  box('metal', FRONT - 0.03, FRONT, 0.4, 0.43, 0.92, 1.3, PALETTE.grey, 0.008);
}

export function createStairDoors(level, materials) {
  const group = new Group();
  for (const name of stairsOf(level)) {
    const side = Math.sign(level.doors[name].inside[0]);
    for (const way of [-1, 1]) {
      const kit = createKit();
      leaf(kit, level.floor.maxX, side, way);
      const holder = new Group();
      holder.add(...kit.meshes(materials));
      // Only the meshes: the holder has to go on taking its place as the leaf slides.
      for (const mesh of holder.children) mesh.matrixAutoUpdate = false;
      holder.userData = { door: name, way };
      group.add(holder);
    }
  }
  return {
    group,
    update(history, time) {
      for (const holder of group.children) {
        const { door, way } = holder.userData;
        holder.position.z = level.doors[door].inside[1] + way * WIDE * openingOf(level, history, door, time);
      }
    },
  };
}
