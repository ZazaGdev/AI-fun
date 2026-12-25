import { describe, expect, it } from 'vitest';
import { PLAYER, STEP, TIME } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { length, minus } from '../src/sim/geometry.js';
import { eyeOf } from '../src/sim/player.js';
import { createAutopilot, playOut } from './autopilot.js';

const STILL = { forward: 0, strafe: 0, yaw: 0, pitch: 0, trigger: false };

const snapshot = (fight) => JSON.stringify([fight.time, fight.steps, fight.rate, fight.player, fight.bots, fight.bullets, fight.events, fight.over]);

function run(fight, inputs) {
  for (const input of inputs) fight.step(input);
  return snapshot(fight);
}

function recorded(seed) {
  const fight = createFight(seed);
  const autopilot = createAutopilot(seed);
  const inputs = [];
  while (!fight.over && fight.time < 20) {
    const input = autopilot(fight);
    inputs.push(input);
    fight.step(input);
  }
  return { inputs, end: snapshot(fight) };
}

describe('the same inputs give the same fight', () => {
  it('in two runs, to the last bit, also after a restart', () => {
    for (const seed of [3, 11]) {
      const { inputs, end } = recorded(seed);
      expect(inputs.length).toBeGreaterThan(200);
      const again = createFight(seed);
      expect(run(again, inputs)).toBe(end);
      again.restart();
      expect(run(again, inputs)).toBe(end);
    }
  });

  it('begins the same after every restart, before and after shots were fired', () => {
    const fight = createFight(7);
    const begin = snapshot(fight);
    for (let k = 0; k < 900; k++) fight.step({ ...STILL, forward: 1, yaw: k / 60, trigger: true });
    fight.restart();
    expect(snapshot(fight)).toBe(begin);
  });
});

describe('time', () => {
  it('opens with a bot bullet hanging 5 m from the eye', () => {
    const fight = createFight();
    expect(fight.bullets).toHaveLength(1);
    expect(length(minus(fight.bullets[0].at, eyeOf(fight.player)))).toBeCloseTo(5, 3);
    expect(fight.bullets[0].by).not.toBe('player');
  });

  it('lets the opening bullet pass a player who stands and looks around', () => {
    const fight = createFight();
    while (fight.bullets.some((bullet) => bullet.id === 0)) fight.step(STILL);
    expect(fight.events.find((event) => event.type === 'end' && event.id === 0).on).toBe('wall');
    expect(fight.steps * STEP).toBeGreaterThan(10);
  });

  it('crawls while you stand: in one real second a bot bullet moves 0.45 m', () => {
    const fight = createFight();
    const from = [...fight.bullets[0].at];
    for (let k = 0; k < 120; k++) fight.step(STILL);
    expect(fight.rate).toBe(TIME.crawl);
    expect(length(minus(fight.bullets[0].at, from))).toBeCloseTo(0.45, 6);
  });

  it('runs while you run: one real second is one second of the world, 15 m for a bot bullet', () => {
    const fight = createFight();
    const run = { ...STILL, strafe: 1 };
    fight.arrived = 3;
    fight.bots.forEach((bot) => Object.assign(bot, { state: 'wait', timer: 1e9 }));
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
    const fight = createFight();
    fight.step({ ...STILL, trigger: true });
    for (let k = 1; k < 30; k++) fight.step(STILL);
    const push = TIME.pushHold + TIME.pushFall / 2;
    expect(fight.time).toBeGreaterThan(push);
    expect(fight.time).toBeLessThan(push + 0.02);
    expect(fight.rate).toBe(TIME.crawl);
  });

  it('lets looking around cost nothing', () => {
    const fight = createFight();
    for (let k = 0; k < 120; k++) fight.step({ ...STILL, yaw: k / 10, pitch: Math.sin(k / 9) });
    expect(fight.time).toBeCloseTo(TIME.crawl, 9);
  });

  it('does not run while you only press against a wall', () => {
    const fight = createFight();
    for (let k = 0; k < 240; k++) fight.step({ ...STILL, forward: -1 });
    expect(fight.player.z).toBeCloseTo(6 - PLAYER.wallRadius, 6);
    expect(fight.rate).toBe(TIME.crawl);
  });
});

describe('over 60 seeds', () => {
  const seeds = Array.from({ length: 60 }, (_, k) => k + 1);

  it('the autopilot wins between 50 and 90 % of the fights, each won one in 3 to 14 s of world time', () => {
    const results = seeds.map((seed) => playOut(createFight(seed), createAutopilot(seed)));
    const won = results.filter((result) => result.over === 'won');
    const spread = (key) => [Math.min(...won.map((r) => r[key])), Math.max(...won.map((r) => r[key]))].map((v) => v.toFixed(2)).join(' to ');
    console.log(`won ${won.length} of 60, world ${spread('time')} s, real ${spread('real')} s`);
    expect(won.length).toBeGreaterThanOrEqual(30);
    expect(won.length).toBeLessThanOrEqual(54);
    for (const result of won) {
      expect(result.time).toBeGreaterThanOrEqual(3);
      expect(result.time).toBeLessThanOrEqual(14);
    }
  });

  it('a player who stands still loses every one within 6 s of world time', () => {
    const times = seeds.map((seed) => {
      const fight = createFight(seed);
      while (!fight.over && fight.time < 6) fight.step(STILL);
      expect(fight.over, `seed ${seed}`).toBe('dead');
      return fight.time;
    });
    console.log(`standing player falls after ${Math.min(...times).toFixed(3)} to ${Math.max(...times).toFixed(3)} s of world time`);
  });
});
