import { describe, expect, it } from 'vitest';
import { createBullet, advanceBullet } from '../src/sim/bullets.js';
import { BOTS, PLAYER, STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { isFree, linksOf, solidsOf } from '../src/sim/level.js';
import { movePlayer } from '../src/sim/player.js';
import { createRandom } from '../src/sim/random.js';
import { AISLES, level, quiet, STILL, toAndFro, until } from './reading-room-helpers.js';

const { turn, places } = level;

describe('the reading room', () => {
  it('has at most 110 boxes, and windows in the shelves of 0.5 to 0.95 m at chest and head', () => {
    expect(level.boxes.length + level.moving(0).length).toBeLessThanOrEqual(110);
    for (const [low, high] of [[1.15, 1.4], [1.48, 1.73]]) {
      for (const shelf of level.shelves) {
        const axis = shelf.along === 'x' ? 0 : 2;
        const other = 2 - axis;
        const to = shelf.from + shelf.chest.length * shelf.bay;
        // Two shelves of one row share its line, and the way between them is no window.
        const here = level.boxes.filter((box) => (box.kind === 'books' || box.kind === 'shelf') && box.min[1] < (low + high) / 2 && box.max[1] > (low + high) / 2
          && Math.abs((box.min[other] + box.max[other]) / 2 - shelf.at) < 0.01 && box.min[axis] > shelf.from - 0.001 && box.max[axis] < to + 0.001);
        const spans = here.map((box) => [box.min[axis], box.max[axis]]).sort((a, b) => a[0] - b[0]);
        let end = shelf.from;
        const windows = [];
        for (const [a, b] of spans) {
          if (a - end > 0.001) windows.push(a - end);
          end = Math.max(end, b);
        }
        expect(windows.length, `the shelf at ${shelf.at} from ${shelf.from} has no window at ${low} m`).toBeGreaterThan(0);
        for (const wide of windows) {
          expect(wide).toBeGreaterThanOrEqual(0.5);
          expect(wide).toBeLessThanOrEqual(0.951);
        }
      }
    }
  });

  it('links every place with every other once it is open, and all but those behind the stacks while they are shut', () => {
    for (const open of [false, true]) {
      const links = linksOf(level, open);
      const names = Object.keys(places).filter((name) => open || !/^north\d$/.test(name));
      const reached = new Set([names[0]]);
      for (const name of reached) for (const next of links[name]) reached.add(next);
      expect([...reached].sort(), open ? 'open' : 'shut').toEqual(names.sort());
    }
  });

  it('keeps the player out of the passages behind the doors', () => {
    for (const [side, z] of [[-1, 4.5], [1, -1.6]]) {
      const player = { ...level.start, x: side * 7.5, z, vx: 0, vz: 0 };
      for (let i = 0; i < 600; i++) movePlayer(player, { yaw: -side * Math.PI / 2, pitch: 0, forward: 1 }, STEP, solidsOf(level));
      expect(side * player.x).toBeCloseTo(9 - PLAYER.wallRadius, 3);
    }
  });
});

describe('no safe corner in the reading room', () => {
  it('hits a player who stands still at any of 30 places within 12 s of world time', () => {
    const random = createRandom(7);
    const spots = [];
    while (spots.length < 30) {
      const [x, z] = [random() * 18 - 9, random() * 10 - 3.4];
      if (isFree(level, x, z) && spots.every(([a, b]) => Math.hypot(a - x, b - z) > 1.4)) spots.push([x, z]);
    }
    const times = spots.map(([x, z], k) => {
      const fight = createFight(level, k + 1);
      Object.assign(fight.player, { x, z });
      while (!fight.over && fight.time < 12) fight.step(STILL);
      expect(fight.over, `standing at ${x.toFixed(1)}, ${z.toFixed(1)}, seed ${k + 1}`).toBe('dead');
      return fight.time;
    });
    console.log(`reading room: a standing player falls after ${Math.min(...times).toFixed(2)} to ${Math.max(...times).toFixed(2)} s of world time`);
  });
});

describe('the stacks', () => {
  it('set off at 8 s, roll for 2.4 s with a soft start and stop, and leave four aisles of 1.4 m', () => {
    const { fight, step } = quiet();
    until(step, () => fight.turnAt !== null);
    expect(fight.turnAt).toBeCloseTo(turn.at, 1);
    until(step, () => fight.openAt !== null);
    expect(fight.openAt - fight.turnAt).toBeCloseTo(turn.glide, 1);

    const speed = (since) => level.moving(since + 0.01)[4].min[0] - level.moving(since)[4].min[0];
    expect(speed(0)).toBeLessThan(speed(1.2) / 10);
    expect(speed(2.38)).toBeLessThan(speed(1.2) / 10);

    const open = level.moving(turn.glide);
    for (const x of AISLES) {
      const inTheWay = open.filter((box) => box.min[0] < x + 0.69 && box.max[0] > x - 0.69);
      expect(inTheWay, `the aisle at ${x}`).toEqual([]);
      expect(open.some((box) => box.min[0] < x + 0.71 && box.max[0] > x - 0.71), `the aisle at ${x} is wider than 1.4 m`).toBe(true);
    }
    until(step, () => fight.turning.every((box) => box.shift[0] === 0), 100);
  });

  it('set off when four have fallen', () => {
    const fight = createFight(level, 1);
    fight.bots.push({ ...fight.bots[1], id: 2 }, { ...fight.bots[1], id: 3 });
    fight.bots.forEach((bot) => (bot.alive = false));
    fight.step(STILL);
    expect(fight.turnAt).not.toBeNull();
  });

  it('let nobody through while they move, and the player walks in once they rest', () => {
    const { fight, step } = quiet();
    fight.bots.forEach((bot) => (bot.alive = false));
    Object.assign(fight.player, { x: AISLES[1], z: -2.6 });
    // To and fro as well, or one who only presses against the barrier would stop the clock.
    const north = () => step({ ...STILL, forward: 1, strafe: toAndFro(fight).strafe });
    let least = fight.player.z;
    until(north, () => {
      least = Math.min(least, fight.player.z);
      return fight.openAt !== null;
    });
    expect(least).toBeGreaterThanOrEqual(-3.4 + PLAYER.wallRadius - 1e-6);
    Object.assign(fight.player, { x: AISLES[1], z: -2.6, vx: 0, vz: 0 });
    until(() => step({ ...STILL, forward: 1 }), () => fight.player.z < -5, 600);
  });

  it('have four bots behind them from the moment they set off, who can be shot through the opening gap and walk when it is open', () => {
    const { fight, step } = quiet();
    fight.bots.forEach((bot) => (bot.alive = false));
    fight.turnAt = null;
    until(step, () => fight.turnAt !== null);
    const behind = fight.bots.slice(2);
    expect(behind.map((bot) => [bot.x, bot.z])).toEqual(AISLES.map((x) => [x, -7.6]));
    const through = () => {
      const bullet = createBullet(99, 'player', [AISLES[1], 1.2, -2.8], [0, 0, -1], PLAYER.bulletSpeed, 0);
      for (let i = 0; i < 60; i++) {
        const met = advanceBullet(bullet, STEP, [{ bot: behind[1], was: [behind[1].x, behind[1].z], now: [behind[1].x, behind[1].z], radius: BOTS.radius, height: BOTS.height }], fight.boxes);
        if (met) return met.target ? 'bot' : met.box.kind;
      }
      return null;
    };
    expect(through()).toBe('stack');
    until(step, () => fight.time >= fight.turnAt + 1.8);
    expect(through()).toBe('bot');

    const out = new Map();
    until(step, () => {
      for (const bot of behind) if (bot.state !== 'stand' && !out.has(bot.id)) out.set(bot.id, fight.time - fight.turnAt);
      return out.size === 4;
    });
    [...out.values()].forEach((time, k) => expect(time).toBeCloseTo(turn.glide + turn.slide + turn.apart * k, 1));
  });
});
