import { describe, expect, it } from 'vitest';
import { BOTS, PLAYER, STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { clear } from '../src/sim/geometry.js';
import { BOXES, DOORWAYS, LINKS, PLACES, ROOM } from '../src/sim/room.js';
import { createAutopilot } from './autopilot.js';

const WALLS = BOXES.filter((box) => box.kind !== 'floor' && box.kind !== 'ceiling' && box.min[1] < 2);

const inWall = ({ x, z }) => WALLS.some(({ min, max }) => Math.hypot(x - Math.max(min[0], Math.min(max[0], x)), z - Math.max(min[2], Math.min(max[2], z))) < BOTS.radius);

function inRoom({ x, z }) {
  if (Math.abs(x) <= ROOM.halfX && Math.abs(z) <= ROOM.halfZ) return true;
  const [north, east] = DOORWAYS;
  return (x > north.from && x < north.to && z < 0 && z > -8) || (z > east.from && z < east.to && x > 0 && x < 10);
}

const inSight = (from, player) => [PLAYER.head, PLAYER.chest].some((y) => clear(from, [player.x, y, player.z], BOXES));

function watch(look) {
  for (let seed = 1; seed <= 60; seed++) {
    const fight = createFight(seed);
    const autopilot = createAutopilot(seed);
    const wander = seed % 2 === 0;
    const aims = new Map();
    while (!fight.over && fight.time < 10 && fight.steps < 2400) {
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
    const reached = new Set(['north']);
    for (const name of reached) for (const next of LINKS[name]) reached.add(next);
    expect(reached.size).toBe(Object.keys(PLACES).length);
  });

  it('never stand in a wall or outside the room', () => {
    watch((fight, events, aims, seed) => {
      for (const bot of fight.bots) {
        expect(inWall(bot), `seed ${seed}, bot ${bot.id} at ${bot.x}, ${bot.z}`).toBe(false);
        expect(inRoom(bot), `seed ${seed}, bot ${bot.id} at ${bot.x}, ${bot.z}`).toBe(true);
      }
    });
  });

  it('never fire without sight, and always aim 0.45 s before a shot', () => {
    let shots = 0;
    watch((fight, events, aims, seed) => {
      for (const event of events) {
        if (event.type === 'aim') aims.set(event.bot, event.time);
        if (event.type !== 'shot' || event.by === 'player') continue;
        shots++;
        const bot = fight.bots[event.by];
        expect(inSight([bot.x, BOTS.eye, bot.z], fight.player), `seed ${seed}, bot ${bot.id} fired blind`).toBe(true);
        expect(clear(event.from, [fight.player.x, PLAYER.chest, fight.player.z], BOXES), `seed ${seed}, shot into a wall`).toBe(true);
        const aimed = event.time - aims.get(event.by);
        expect(aimed).toBeGreaterThan(BOTS.aim - 1e-9);
        expect(aimed).toBeLessThan(BOTS.aim + STEP + 1e-9);
      }
    });
    expect(shots).toBeGreaterThan(100);
  });

  it('come two at once, then at 1.5, 3 and 4.5 s, sooner when only one is left', () => {
    const fight = createFight();
    fight.bots.forEach((bot) => (bot.state = 'wait', bot.timer = 1e9));
    fight.bullets = [];
    const came = [];
    for (let k = 0; came.length < 3 && k < 1200; k++) {
      for (const event of fight.step({ forward: 1, yaw: k / 30, pitch: 0 })) if (event.type === 'in') came.push(event.time);
      fight.bullets = [];
    }
    came.forEach((time, k) => expect(time).toBeCloseTo(BOTS.arrivals[k], 1));
    fight.restart();
    fight.bots[0].alive = false;
    expect(fight.step({ yaw: 0, pitch: 0 }).map((event) => event.type)).toContain('in');
  });

  it('are all down when the fight is won, and can no longer hit', () => {
    const fight = createFight();
    fight.arrived = BOTS.arrivals.length;
    fight.bots.push(...[2, 3, 4].map((id) => ({ ...fight.bots[1], id, alive: false })));
    fight.bots.forEach((bot) => (bot.alive = false));
    fight.step({ yaw: 0, pitch: 0 });
    expect(fight.over).toBe('won');
    for (let k = 0; k < 2000; k++) fight.step({ yaw: 0, pitch: 0, forward: k % 2 });
    expect(fight.player.dead).toBe(false);
  });
});
