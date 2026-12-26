import { describe, expect, it } from 'vitest';
import { createBullet } from '../src/sim/bullets.js';
import { BOTS, PLAYER, SEED, STEP, TIME } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { anglesTo, length, minus } from '../src/sim/geometry.js';
import { isFree } from '../src/sim/level.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { eyeOf } from '../src/sim/player.js';
import { createRandom } from '../src/sim/random.js';
import { createAutopilot, paceOf, playOut } from './autopilot.js';

const STILL = { forward: 0, strafe: 0, yaw: 0, pitch: 0, trigger: false };
const fightOf = (seed) => createFight(FIRST_TRAIN, seed);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const snapshot = (fight) => JSON.stringify([fight.time, fight.steps, fight.rate, fight.player, fight.bots, fight.bullets, fight.guns, fight.boxes, fight.events, fight.over]);

function run(fight, inputs) {
  for (const input of inputs) fight.step(input);
  return snapshot(fight);
}

function recorded(seed) {
  const fight = fightOf(seed);
  const autopilot = createAutopilot(seed);
  const inputs = [];
  while (!fight.over && fight.time < 30) {
    const input = autopilot(fight);
    inputs.push(input);
    fight.step(input);
  }
  return { inputs, end: snapshot(fight), types: new Set(fight.events.map((event) => event.type)) };
}

describe('the same inputs give the same fight', () => {
  it('in two runs, to the last bit, also after a restart, with throws, dropped guns and the train', () => {
    for (const seed of [SEED, 4]) {
      const { inputs, end, types } = recorded(seed);
      expect(inputs.length).toBeGreaterThan(200);
      for (const type of ['throw', 'drop', 'take', 'train', 'doors']) expect(types, `seed ${seed} has no ${type}`).toContain(type);
      const again = fightOf(seed);
      expect(run(again, inputs)).toBe(end);
      again.restart();
      expect(run(again, inputs)).toBe(end);
    }
  });

  it('begins the same after every restart, before and after shots were fired', () => {
    const fight = fightOf(7);
    const begin = snapshot(fight);
    for (let k = 0; k < 900; k++) fight.step({ ...STILL, forward: 1, yaw: k / 60, trigger: true, throw: k === 700 });
    fight.restart();
    expect(snapshot(fight)).toBe(begin);
  });
});

describe('time', () => {
  it('opens with a bot bullet hanging 2.2 m from the eye, to the left of the head and on its way past it', () => {
    const fight = fightOf();
    expect(fight.bullets).toHaveLength(1);
    const [bullet] = fight.bullets;
    const eye = eyeOf(fight.player);
    const away = minus(eye, bullet.at);
    expect(length(away)).toBeCloseTo(2.2, 3);
    expect(bullet.by).not.toBe('player');
    const ahead = dot(away, bullet.dir);
    const miss = length(minus(away, bullet.dir.map((each) => each * ahead)));
    expect(ahead).toBeGreaterThan(2);
    expect(miss).toBeGreaterThanOrEqual(0.55);
    expect(miss).toBeLessThanOrEqual(0.75);
    expect(bullet.at[0]).toBeLessThan(eye[0]);
    const [bot] = fight.bots;
    expect(bullet.by).toBe(bot.id);
    expect(Math.cos(bot.facing - anglesTo([bot.x, 0, bot.z], [eye[0], 0, eye[2]]).yaw), 'the bot that has just fired faces the player').toBeCloseTo(1, 6);
    expect(Math.hypot(bullet.from[0] - bot.x, bullet.from[2] - bot.z), 'it starts at the gun, not in the chest').toBeGreaterThan(0.3);
  });

  it('lets the opening bullet pass a player who stands and looks around', () => {
    const fight = fightOf();
    while (fight.bullets.some((bullet) => bullet.id === 0)) fight.step(STILL);
    expect(fight.events.find((event) => event.type === 'end' && event.id === 0).on).toBe('wall');
    expect(fight.steps * STEP).toBeGreaterThan(5);
    expect(fight.over).toBeNull();
  });

  it('crawls while you stand: in one real second a bot bullet moves 0.45 m', () => {
    const fight = fightOf();
    const from = [...fight.bullets[0].at];
    for (let k = 0; k < 120; k++) fight.step(STILL);
    expect(fight.rate).toBe(TIME.crawl);
    expect(length(minus(fight.bullets[0].at, from))).toBeCloseTo(0.45, 6);
  });

  it('runs while you run: one real second is one second of the world, 15 m for a bot bullet', () => {
    const fight = fightOf();
    const run = { ...STILL, strafe: -1 };
    fight.arrived = FIRST_TRAIN.arrivals.length;
    fight.bots.forEach((bot) => Object.assign(bot, { state: 'wait', timer: 1e9 }));
    // One with a long way ahead of it, high over the platform: the opening bullet is in the wall before the measure is taken.
    fight.bullets = [createBullet(0, 0, [-12, 3.5, -1.5], [1, 0, 0], BOTS.bulletSpeed, 0)];
    for (let k = 0; k < 30; k++) fight.step(run);
    const [time, at] = [fight.time, [...fight.bullets[0].at]];
    fight.step(run);
    expect(length(minus(fight.bullets[0].at, at))).toBeCloseTo(15 * STEP, 6);
    for (let k = 31; k < 150; k++) fight.step(run);
    expect(fight.over).toBeNull();
    expect((fight.time - time) * 15).toBeGreaterThan(14.8);
    expect((fight.time - time) * 15).toBeLessThanOrEqual(15.001);
  });

  it('runs for a moment after a shot, also when you stand', () => {
    const fight = fightOf();
    fight.step({ ...STILL, trigger: true });
    for (let k = 1; k < 30; k++) fight.step(STILL);
    const push = TIME.pushHold + TIME.pushFall / 2;
    expect(fight.time).toBeGreaterThan(push);
    expect(fight.time).toBeLessThan(push + 0.02);
    expect(fight.rate).toBe(TIME.crawl);
  });

  it('lets looking around cost nothing', () => {
    const fight = fightOf();
    for (let k = 0; k < 120; k++) fight.step({ ...STILL, yaw: k / 10, pitch: Math.sin(k / 9) });
    expect(fight.time).toBeCloseTo(TIME.crawl, 9);
  });

  it('does not run while you only press against a wall', () => {
    const fight = fightOf();
    for (let k = 0; k < 240; k++) fight.step({ ...STILL, forward: -1 });
    expect(fight.player.z).toBeCloseTo(FIRST_TRAIN.floor.maxZ - PLAYER.wallRadius, 6);
    expect(fight.rate).toBe(TIME.crawl);
  });
});

describe('no safe corner', () => {
  it('hits a player who stands still at any of 40 places within 9 s of world time', () => {
    const random = createRandom(7);
    const spots = [];
    while (spots.length < 40) {
      const [x, z] = [random() * 25 - 12.5, random() * 7.2 - 3.4];
      if (isFree(FIRST_TRAIN, x, z) && spots.every(([a, b]) => Math.hypot(a - x, b - z) > 1.4)) spots.push([x, z]);
    }
    const times = spots.map(([x, z], k) => {
      const fight = fightOf(k + 1);
      Object.assign(fight.player, { x, z });
      while (!fight.over && fight.time < 9) fight.step(STILL);
      expect(fight.over, `standing at ${x.toFixed(1)}, ${z.toFixed(1)}, seed ${k + 1}`).toBe('dead');
      return fight.time;
    });
    console.log(`a standing player falls after ${Math.min(...times).toFixed(2)} to ${Math.max(...times).toFixed(2)} s of world time`);
  });
});

describe('over 60 seeds', () => {
  const fights = Array.from({ length: 60 }, (_, k) => {
    const fight = fightOf(k + 1);
    return { fight, seed: k + 1, ...playOut(fight, createAutopilot(k + 1)) };
  });

  it('the made-up player wins between 45 and 85 % of the fights, each won one in 9 to 26 s of world time', () => {
    const won = fights.filter((one) => one.over === 'won');
    const spread = (key) => [Math.min(...won.map((r) => r[key])), Math.max(...won.map((r) => r[key]))].map((v) => v.toFixed(2)).join(' to ');
    console.log(`won ${won.length} of 60, world ${spread('time')} s, real ${spread('real')} s`);
    expect(won.length).toBeGreaterThanOrEqual(27);
    expect(won.length).toBeLessThanOrEqual(51);
    for (const { time, seed } of won) {
      expect(time, `seed ${seed}`).toBeGreaterThanOrEqual(9);
      expect(time, `seed ${seed}`).toBeLessThanOrEqual(26);
    }
  });

  it('never lets more than 3.5 s of world time pass without a shot, a fall, a throw or an arrival', () => {
    for (const { fight, seed } of fights) expect(paceOf(fight), `seed ${seed}`).toBeLessThanOrEqual(3.5);
  });

  it('the seed the game starts with can be won, with a gun thrown and one caught in the air', () => {
    const fight = fightOf(SEED);
    expect(playOut(fight, createAutopilot(SEED)).over).toBe('won');
    const types = fight.events.map((event) => (event.type === 'take' && event.air ? 'catch' : event.type));
    expect(types).toContain('throw');
    expect(types).toContain('catch');
  });
});
