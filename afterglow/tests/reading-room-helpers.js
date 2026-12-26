import { expect } from 'vitest';
import { PLAYER } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { READING_ROOM } from '../src/sim/levels/reading-room.js';

export const level = READING_ROOM;
export const STILL = { forward: 0, strafe: 0, yaw: 0, pitch: 0, trigger: false };
export const AISLES = [1, 2, 3, 4].map((n) => level.places[`north${n}`][0]);

export const toAndFro = (fight) => ({ ...STILL, strafe: Math.floor(fight.steps / 60) % 2 ? 1 : -1 });

export const hold = (fight) => {
  for (const bot of fight.bots) if (bot.state !== 'stand') Object.assign(bot, { state: 'wait', timer: 1e9 });
  fight.bullets = [];
};

export const overlaps = (box, x, z, radius, height = PLAYER.height) => box.min[0] - x < radius && x - box.max[0] < radius
  && box.min[2] - z < radius && z - box.max[2] < radius && box.min[1] < height && box.max[1] > 0.01
  && Math.hypot(x - Math.max(box.min[0], Math.min(box.max[0], x)), z - Math.max(box.min[2], Math.min(box.max[2], z))) < radius;

export function quiet(seed = 1) {
  const fight = createFight(level, seed);
  fight.arrived = level.arrivals.length;
  const step = (input = toAndFro(fight)) => {
    hold(fight);
    return fight.step(input);
  };
  return { fight, step };
}

export function until(step, done, most = 4000) {
  for (let i = 0; i < most && !done(); i++) step();
  expect(done(), 'the fight never got there').toBeTruthy();
}
