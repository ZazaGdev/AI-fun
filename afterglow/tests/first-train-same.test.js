import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { createAutopilot } from './autopilot.js';

// Only numbers of what happened go in, because a rename of an event or a field must not change a hash.
function hashOf(seed) {
  const fight = createFight(FIRST_TRAIN, seed);
  const next = createAutopilot(seed);
  const hash = createHash('sha256');
  let read = 0;
  const take = () => {
    const shots = fight.events.slice(read).filter((event) => event.from && event.dir).map((event) => [event.time, event.from, event.dir]);
    read = fight.events.length;
    hash.update(JSON.stringify([
      fight.time, fight.player.x, fight.player.z, fight.player.held?.rounds ?? null, fight.over,
      fight.bots.map((bot) => [bot.x, bot.z, bot.alive]),
      fight.guns.map((gun) => [gun.id, gun.rounds, gun.state, gun.at]),
      shots,
    ]));
  };
  take();
  while (!fight.over && fight.time < 40 && fight.steps < 120 * 600) {
    fight.step(next(fight));
    take();
  }
  return hash.digest('hex').slice(0, 16);
}

const BEFORE_LEVEL_2 = [
  '1d0b511136b9397b',
  'f21b67c6cead2d4f',
  'fbb0498922d0e9bb',
  '8369f7449d11aeb6',
  'c63c18c2513ab5b0',
  '38b56585eb679b07',
  '375044070aa839f0',
  '2ab3cb7103e8431a',
  '336d5d6b2155c791',
  '7d814acc44c2958b',
  '3ea84922e9f64318',
  '1b4ad2b2e1fb6827',
];

describe('the first train', () => {
  it('plays as it did before there was a second place, in 12 fights to the last bit', () => {
    const now = Array.from({ length: 12 }, (_, k) => hashOf(k + 1));
    expect(now, 'level 1 must play exactly as before: give the new behaviour a place in the new level\'s data (src/sim/levels/) instead of changing what level 1 goes through, and never write new hashes here').toEqual(BEFORE_LEVEL_2);
  });
});
