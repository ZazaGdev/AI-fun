import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createCity } from '../src/picture/city.js';
import { southOnly } from '../src/picture/library/city.js';
import { clockHands } from '../src/picture/library/clock.js';
import { stackPose, wheelAngle } from '../src/picture/library/stacks.js';
import { pagesOf, shakesPages } from '../src/picture/pages.js';
import { PLAYER } from '../src/sim/feel.js';
import { solidsOf } from '../src/sim/level.js';
import { READING_ROOM as ROOM } from '../src/sim/levels/reading-room.js';

const TURN = Math.PI * 2;

const at = (page, age) => {
  const position = new Vector3();
  const quaternion = new Quaternion();
  page.at(age, position, quaternion);
  return { position, quaternion };
};

function hits() {
  const made = [];
  let n = 0;
  for (const { kind, min, max } of ROOM.boxes.filter((box) => box.kind === 'books' || box.kind === 'trolley')) {
    for (const share of [0.05, 0.5, 0.95]) {
      const x = min[0] + (max[0] - min[0]) * share;
      const y = (min[1] + max[1]) / 2;
      const z = min[2] + (max[2] - min[2]) * share;
      for (const [normal, where] of [[[0, 0, 1], [x, y, max[2]]], [[0, 0, -1], [x, y, min[2]]], [[1, 0, 0], [max[0], y, z]], [[-1, 0, 0], [min[0], y, z]], [[0, 1, 0], [x, max[1], z]]]) {
        made.push({ n: n++, kind, normal, at: where, time: 1, dir: [0, 0, -1] });
      }
    }
  }
  return made;
}

describe('pages shaken out of the books', () => {
  const all = hits();
  const solids = solidsOf(ROOM).filter((box) => box.kind !== 'barrier' && box.min[1] < 0.5);

  it('are three to six and the same for the same hit and age', () => {
    const counts = new Set();
    for (const hit of all) {
      const [first, again] = [pagesOf(hit, ROOM), pagesOf(hit, ROOM)];
      counts.add(first.length);
      first.forEach((page, i) => {
        for (const age of [0, 0.4, 1.7, 20]) expect(at(page, age)).toEqual(at(again[i], age));
      });
    }
    expect([...counts].sort()).toEqual([3, 4, 5, 6]);
  });

  it('flutter down from the hit and then lie on the floor in the room, in no shelf or other thing', () => {
    for (const hit of all) {
      for (const page of pagesOf(hit, ROOM)) {
        const start = at(page, 0).position;
        expect(Math.hypot(start.x - hit.at[0], start.z - hit.at[2])).toBeLessThan(0.15);
        let above = start.y;
        for (let k = 1; k <= 10; k++) {
          const y = at(page, (page.lands * k) / 10).position.y;
          expect(y).toBeLessThanOrEqual(above + 1e-9);
          above = y;
        }
        const rest = at(page, page.lands).position;
        expect(rest.y).toBeLessThan(0.02);
        expect(at(page, page.lands + 30)).toEqual(at(page, page.lands));
        expect(rest.x).toBeGreaterThan(ROOM.floor.minX);
        expect(rest.x).toBeLessThan(ROOM.floor.maxX);
        expect(rest.z).toBeGreaterThan(ROOM.floor.minZ);
        expect(rest.z).toBeLessThan(ROOM.floor.maxZ);
        for (const { min, max, kind } of solids) {
          const inside = rest.x > min[0] - 0.08 && rest.x < max[0] + 0.08 && rest.z > min[2] - 0.08 && rest.z < max[2] + 0.08;
          expect(inside, `a page lies in a ${kind} at ${rest.x.toFixed(2)} ${rest.z.toFixed(2)} after hit ${hit.n}. Send it further out in src/picture/pages.js.`).toBe(false);
        }
      }
    }
  });

  it('come from books and from the open sides of the stacks, not from their fronts or a wall', () => {
    expect(shakesPages({ kind: 'books', normal: [0, 0, 1] })).toBe(true);
    expect(shakesPages({ kind: 'stack', normal: [1, 0, 0] })).toBe(true);
    expect(shakesPages({ kind: 'stack', normal: [0, 0, 1] })).toBe(false);
    expect(shakesPages({ kind: 'wall', normal: [0, 0, 1] })).toBe(false);
    expect(shakesPages({ kind: 'shelf', normal: [0, 0, 1] })).toBe(false);
  });
});

describe('the hand wheels of the stacks', () => {
  it('stand as far round as their block has rolled, whenever one looks', () => {
    const closed = ROOM.moving(0);
    for (const time of [3, 5, 5.6, 6.3, 7.4, 30]) {
      stackPose(ROOM, 5, time).forEach(({ shift, angle }, i) => {
        expect(shift).toBeCloseTo(ROOM.moving(Math.max(0, time - 5))[i].min[0] - closed[i].min[0], 9);
        expect(angle).toBe(wheelAngle(shift));
      });
      expect(stackPose(ROOM, 5, time)).toEqual(stackPose(ROOM, 5, time));
    }
    expect(stackPose(ROOM, null, 9).every(({ angle }) => angle === 0 || Object.is(angle, -0))).toBe(true);
  });

  it('turn more than once on every block that moves and not at all on the middle one', () => {
    const open = stackPose(ROOM, 5, 30);
    expect(Math.abs(open[2].angle)).toBe(0);
    for (const i of [0, 1, 3, 4]) expect(Math.abs(open[i].angle)).toBeGreaterThan(TURN);
    expect(open[4].angle).toBeLessThan(0);
    expect(open[0].angle).toBeGreaterThan(0);
  });
});

describe('the clock', () => {
  it('starts two minutes before noon and jumps once in each second of world time', () => {
    const start = clockHands(0);
    expect(start.minute / TURN * 60).toBeCloseTo(58, 0);
    expect(start.second).toBeCloseTo((2 / 60) * TURN, 9);
    expect(clockHands(0.99)).toEqual(start);
    expect(clockHands(1).second - start.second).toBeCloseTo(TURN / 60, 9);
    expect(clockHands(118).minute).toBeCloseTo(0, 9);
    expect(clockHands(118).hour).toBeCloseTo(0, 9);
  });
});

describe('the city round the reading room', () => {
  it('is nowhere to be seen over the walls, from any place one can stand', () => {
    const [blocks, windows] = createCity(southOnly(ROOM));
    const { minX, maxX, minZ, maxZ } = ROOM.floor;
    const top = 5.2;
    let worst = null;
    const eyes = [];
    for (let x = minX + 0.3; x <= maxX; x += 2.9) for (let z = minZ + 0.3; z <= maxZ; z += 1.6) eyes.push([x, z]);
    for (const mesh of [blocks, windows]) {
      const { position } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i += 3) {
        const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)];
        if (py <= PLAYER.eye) continue;
        for (const [x, z] of eyes) {
          const out = Math.min(1, ...[[px - x, minX - x, maxX - x], [pz - z, minZ - z, maxZ - z]].map(([way, low, high]) => (way > 0 ? high / way : way < 0 ? low / way : 1)));
          if (out < 1 && PLAYER.eye + (py - PLAYER.eye) * out > top) worst = [px, py, pz, x, z];
        }
      }
    }
    expect(worst, 'a building shows above the walls: lower it in src/picture/library/city.js').toBeNull();
    expect(blocks.geometry.attributes.position.count).toBeGreaterThan(1000);
  });
});
