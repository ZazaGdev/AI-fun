import { describe, expect, it } from 'vitest';
import { advanceBullet, createBullet } from '../src/sim/bullets.js';
import { BOTS, PLAYER, STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { createAutopilot, playOut } from './autopilot.js';

const { turn: train } = FIRST_TRAIN;
const STOPS = train.glide;
const OPEN = train.glide + train.opens + train.slide;
const DOORS = train.doors.map((name) => FIRST_TRAIN.doors[name].inside[0]);

const overlaps = (box, x, z, radius, height) => box.min[1] < height && box.max[1] > 0.01
  && Math.hypot(x - Math.max(box.min[0], Math.min(box.max[0], x)), z - Math.max(box.min[2], Math.min(box.max[2], z))) < radius;

function movingAt(since, step = STEP) {
  const before = FIRST_TRAIN.moving(since - step);
  return FIRST_TRAIN.moving(since).map((each, i) => ({ ...each, shift: [each.min[0] - before[i].min[0], 0, 0] }));
}

describe('the train', () => {
  it('comes in from far off, slows down evenly, stops with its doors at the bots and opens them', () => {
    const speed = (since) => FIRST_TRAIN.moving(since)[0].min[0] - FIRST_TRAIN.moving(since - 0.01)[0].min[0];
    const slowing = [0.5, 1, 1.5, 2].map((since) => speed(since) - speed(since + 0.1));
    for (const each of slowing) expect(each).toBeCloseTo(slowing[0], 6);
    expect(FIRST_TRAIN.moving(0)[0].min[0]).toBeLessThan(-40);
    expect(FIRST_TRAIN.moving(STOPS)).toEqual(FIRST_TRAIN.moving(STOPS + train.opens));
    for (const x of DOORS) {
      const inTheWay = (since) => FIRST_TRAIN.moving(since).filter((box) => box.max[2] > -4.4 && box.min[1] < 1 && box.max[1] > 0.01 &&box.min[0] < x + 0.45 && box.max[0] > x - 0.45);
      expect(inTheWay(STOPS).map((box) => box.kind), `door at ${x}`).toEqual(['door', 'door']);
      expect(inTheWay(OPEN), `door at ${x}`).toEqual([]);
    }
  });

  it('sets off when three have fallen or at 7 s, and the doors open 0.4 s after it stops', () => {
    const late = createFight(FIRST_TRAIN, 1);
    late.bots.forEach((bot) => Object.assign(bot, { state: 'wait', timer: 1e9 }));
    while (late.turnAt === null) {
      late.bullets = [];
      late.step({ strafe: 0, yaw: 0, pitch: 0, trigger: true });
      late.bots.forEach((bot) => Object.assign(bot, { alive: true, state: 'wait', timer: 1e9 }));
      late.player.held = { rounds: 4 };
    }
    expect(late.turnAt).toBeCloseTo(train.at, 1);

    const early = createFight(FIRST_TRAIN, 1);
    early.bots.push({ ...early.bots[1], id: 2 });
    early.bots.forEach((bot) => (bot.alive = false));
    early.arrived = 2;
    early.step({ yaw: 0, pitch: 0 });
    expect(early.turnAt).not.toBeNull();
    while (early.openAt === null) early.step({ yaw: 0, pitch: 0, forward: early.steps % 2 });
    expect(early.openAt - early.turnAt).toBeCloseTo(train.glide + train.opens, 1);
    expect(early.bots.slice(3).map((bot) => bot.x)).toEqual(DOORS);
  });

  it('lets four step out one after the other, 0.35 s apart', () => {
    const fight = createFight(FIRST_TRAIN, 1);
    fight.bots.forEach((bot) => (bot.alive = false));
    fight.arrived = 2;
    fight.turnAt = 0;
    const out = new Map();
    while (out.size < 4 && fight.time < 10) {
      fight.bullets = [];
      fight.step({ yaw: 0, pitch: 0, forward: 0, strafe: Math.floor(fight.steps / 60) % 2 ? 1 : -1 });
      for (const bot of fight.bots.slice(2)) if (bot.state !== 'stand' && !out.has(bot.id)) out.set(bot.id, fight.time);
    }
    const times = [...out.values()];
    expect(times).toHaveLength(4);
    times.slice(1).forEach((time, k) => expect(time - times[k]).toBeCloseTo(train.apart, 1));
  });

  it('keeps a door shut, also for a bullet, before a bot that has to wait, and opens it when he comes', () => {
    const fight = createFight(FIRST_TRAIN, 1);
    let steps = 0;
    const step = () => {
      for (const bot of fight.bots) if (bot.state !== 'stand') Object.assign(bot, { state: 'wait', timer: 1e9 });
      fight.bullets = [];
      fight.step({ yaw: 0, pitch: 0, strafe: Math.floor(steps++ / 60) % 2 ? 1 : -1 });
    };
    const kindMetAt = (x) => {
      const bullet = createBullet(99, 'player', [x, 1.2, -3.9], [0, 0, -1], PLAYER.bulletSpeed, 0);
      for (let i = 0; i < 60; i++) {
        const met = advanceBullet(bullet, STEP, [], fight.boxes);
        if (met) return met.box.max[2] > -4.5 ? met.box.kind : 'far wall';
      }
      return null;
    };
    while (fight.openAt === null) step();
    while (fight.time < fight.openAt + 2) step();
    expect(fight.waiting.length, 'with four alive at the stop, all in the train have to wait').toBe(4);
    expect(DOORS.map((x) => kindMetAt(x + 0.2)), 'see fight.opened in src/sim/arrivals.js').toEqual(Array(4).fill('door'));

    const gone = fight.bots.find((bot) => bot.alive);
    fight.fell(gone, { by: 'bullet', at: [gone.x, 1.2, gone.z], dir: [0, 0, -1], speed: 26 });
    const from = fight.time;
    while (fight.time < from + train.slide + 0.05) step();
    expect(DOORS.map((x) => kindMetAt(x + 0.2))).toEqual(['far wall', 'door', 'door', 'door']);
    while (fight.time < from + train.slide + 1) step();
    expect(fight.turning.every((box) => box.shift[0] === 0)).toBe(true);
  });

  it('never moves through a bot or the player', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const fight = createFight(FIRST_TRAIN, seed);
      const autopilot = createAutopilot(seed);
      let through = null;
      playOut(fight, (now) => {
        for (const box of now.turning ?? []) {
          for (const bot of now.bots) if (bot.alive && overlaps(box, bot.x, bot.z, BOTS.radius - 0.01, BOTS.height)) through ??= `bot ${bot.id} at ${now.time}`;
          if (overlaps(box, now.player.x, now.player.z, PLAYER.wallRadius, PLAYER.height)) through ??= `player at ${now.time}`;
        }
        return autopilot(now);
      });
      expect(through, `seed ${seed}`).toBeNull();
    }
  });

  it('stops a bullet flying at its side while it moves', () => {
    const bullet = createBullet(0, 'player', [0, 1, -3.9], [0, 0, -1], PLAYER.bulletSpeed, 0);
    let met = null;
    for (let step = 1; step < 40 && !met; step++) met = advanceBullet(bullet, STEP, [], movingAt(1.6 + step * STEP));
    expect(met.box.kind).toBe('train');
  });

  it('stops a bullet across its way, though its front passes farther in one step than it is thick', () => {
    const since = 0.2;
    const boxes = movingAt(since);
    const before = FIRST_TRAIN.moving(since - STEP);
    const nose = Math.max(...boxes.map((box) => box.max[0]));
    const wasNose = Math.max(...before.map((box) => box.max[0]));
    expect(nose - wasNose).toBeGreaterThan(0.2);
    const bullet = createBullet(0, 'player', [wasNose + 0.05, 1, -5.5], [0, 0, 1], PLAYER.bulletSpeed, 0);
    expect(advanceBullet(createBullet(1, 'player', bullet.from, bullet.dir, PLAYER.bulletSpeed, 0), STEP, [], boxes.map(({ min, max }) => ({ min, max })))).toBeNull();
    expect(advanceBullet(bullet, STEP, [], boxes)).not.toBeNull();
  });
});
