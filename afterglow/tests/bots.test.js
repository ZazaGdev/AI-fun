import { describe, expect, it } from 'vitest';
import { BOTS, PLAYER, STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { clear } from '../src/sim/geometry.js';
import { linksOf } from '../src/sim/level.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { createAutopilot } from './autopilot.js';

const { boxes, doors, places, turn: train } = FIRST_TRAIN;
const standing = (box) => box.min[1] < 2 && box.max[1] > 0.01;
const WALLS = boxes.filter(standing);

const inBoxes = (list, { x, z }) => list.some(({ min, max }) => Math.hypot(x - Math.max(min[0], Math.min(max[0], x)), z - Math.max(min[2], Math.min(max[2], z))) < BOTS.radius);

function inPlace({ x, z }, fight) {
  if (Math.abs(x) <= 13 && Math.abs(z) <= 4) return true;
  if (Math.abs(x) <= 14.6 && Math.abs(z) <= 0.9) return true;
  return fight.openAt !== null && z > -7 && train.doors.some((name) => Math.abs(x - doors[name].inside[0]) < 0.7);
}

const inSight = (from, player, all) => [PLAYER.head, PLAYER.chest].some((y) => clear(from, [player.x, y, player.z], all));

function watch(look) {
  for (let seed = 1; seed <= 60; seed++) {
    const fight = createFight(FIRST_TRAIN, seed);
    const autopilot = createAutopilot(seed);
    const wander = seed % 2 === 0;
    const aims = new Map();
    while (!fight.over && fight.time < 20 && fight.steps < 4000) {
      const input = wander ? { forward: 1, strafe: 0, yaw: fight.steps / 90 + seed, pitch: 0, trigger: false } : autopilot(fight);
      const events = fight.step(input);
      look(fight, events, aims, seed);
      // The player who only walks about is spared, so that the bots go on firing from many places.
      if (wander) fight.bullets = fight.bullets.filter((bullet) => bullet.by === 'player');
    }
  }
}

describe('bots', () => {
  it('can walk between all their places', () => {
    const links = linksOf(FIRST_TRAIN);
    const reached = new Set(['north']);
    for (const name of reached) for (const next of links[name]) reached.add(next);
    expect(reached.size).toBe(Object.keys(places).length);
    for (const name of train.doors) expect(reached).toContain(doors[name].place);
  });

  it('never stand in a wall or on the track, and never more than four are alive', () => {
    watch((fight, events, aims, seed) => {
      expect(fight.bots.filter((bot) => bot.alive).length, `seed ${seed}`).toBeLessThanOrEqual(BOTS.mostAlive);
      for (const bot of fight.bots) {
        if (!bot.alive) continue;
        const where = `seed ${seed}, bot ${bot.id} at ${bot.x}, ${bot.z}`;
        expect(inBoxes(WALLS, bot), where).toBe(false);
        expect(inBoxes((fight.turning ?? []).filter(standing), bot), where).toBe(false);
        expect(inPlace(bot, fight), where).toBe(true);
      }
    });
  }, 120000);

  it('never fire without sight, and always aim 0.45 s before a shot', () => {
    let shots = 0;
    watch((fight, events, aims, seed) => {
      for (const event of events) {
        if (event.type === 'aim') aims.set(event.bot, event.time);
        if (event.type !== 'shot' || event.by === 'player') continue;
        shots++;
        const bot = fight.bots[event.by];
        expect(inSight([bot.x, BOTS.eye, bot.z], fight.player, fight.boxes), `seed ${seed}, bot ${bot.id} fired blind`).toBe(true);
        expect(inSight(event.from, fight.player, fight.boxes), `seed ${seed}, shot into a wall`).toBe(true);
        const aimed = event.time - aims.get(event.by);
        expect(aimed).toBeGreaterThan(BOTS.aim - 1e-9);
        expect(aimed).toBeLessThan(BOTS.aim + STEP + 1e-9);
      }
    });
    expect(shots).toBeGreaterThan(100);
  });

  it('aim at the chest when it can be seen, and over a low board at the head', () => {
    for (const [z, height] of [[1, PLAYER.chest], [-3, PLAYER.head]]) {
      const fight = createFight(FIRST_TRAIN, 1);
      const [bot] = fight.bots;
      Object.assign(fight.player, { x: 0, z: -0.6 });
      Object.assign(bot, z === -3 ? { x: 0, z: -2.3 } : { x: 0, z: 0.6 }, { state: 'aim', timer: 0 });
      fight.bots.length = 1;
      fight.bullets = [];
      const shot = fight.step({ yaw: 0, pitch: 0 }).find((event) => event.type === 'shot');
      const flat = Math.hypot(shot.dir[0], shot.dir[2]);
      const far = Math.hypot(fight.player.x - shot.from[0], fight.player.z - shot.from[2]);
      const got = shot.from[1] + (shot.dir[1] / flat) * far;
      expect(Math.abs(got - height), `aimed ${got.toFixed(2)} m high, wanted ${height} m: see aimAt in src/sim/bots.js`).toBeLessThan(0.15);
    }
  });

  it('shove a player who is nearer than 0.9 m, and that is a hit', () => {
    for (const [off, dies] of [[0.89, true], [0.91, false]]) {
      const fight = createFight(FIRST_TRAIN, 1);
      fight.bots.forEach((bot) => Object.assign(bot, { state: 'wait', timer: 1e9 }));
      fight.bullets = [];
      Object.assign(fight.bots[0], { x: fight.player.x - off, z: fight.player.z });
      fight.step({ yaw: 0, pitch: 0 });
      expect(fight.player.dead, `${off} m`).toBe(dies);
      if (dies) expect(fight.events.at(-1)).toMatchObject({ type: 'dead', how: 'shove', by: 0 });
    }
  });

  it('come two at once, then up the stairs at 1.8 and 3.6 s, sooner when fewer than two are left', () => {
    const calm = (fight) => {
      fight.bots.forEach((bot) => Object.assign(bot, { state: 'wait', timer: 1e9 }));
      fight.bullets = [];
    };
    const fight = createFight(FIRST_TRAIN, 1);
    expect(fight.bots).toHaveLength(2);
    calm(fight);
    const came = [];
    for (let k = 0; came.length < 2 && k < 2400; k++) {
      for (const event of fight.step({ forward: 0, strafe: Math.floor(k / 40) % 2 ? 1 : -1, yaw: 0, pitch: 0 })) if (event.type === 'in') came.push([event.time, event.door]);
      calm(fight);
    }
    came.forEach(([time], k) => expect(time).toBeCloseTo(FIRST_TRAIN.arrivals[k].at, 1));
    expect(came.map(([, door]) => door)).toEqual(['west', 'east']);
    fight.restart();
    fight.bots[0].alive = false;
    expect(fight.step({ yaw: 0, pitch: 0 }).map((event) => event.type)).toContain('in');
  });

  it('are all down when the fight is won, and can no longer hit', () => {
    const fight = createFight(FIRST_TRAIN, 1);
    fight.arrived = FIRST_TRAIN.arrivals.length;
    fight.waiting = [];
    fight.bots.push(...[2, 3, 4, 5, 6, 7].map((id) => ({ ...fight.bots[1], id, alive: false })));
    fight.bots.forEach((bot) => (bot.alive = false));
    fight.step({ yaw: 0, pitch: 0 });
    expect(fight.over).toBe('won');
    for (let k = 0; k < 2000; k++) fight.step({ yaw: 0, pitch: 0, forward: k % 2 });
    expect(fight.player.dead).toBe(false);
  });
});
