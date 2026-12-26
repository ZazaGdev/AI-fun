import { expect, it } from 'vitest';
import { AISLES, level, quiet, STILL, until } from './reading-room-helpers.js';

// From the corridor every hidden spot is seen, so nobody who waits could ever come in there.
it.each([[AISLES[1], -7.4], [AISLES[3], -7.4], [0, -7.9], [-8, -7.9]])('one who stands behind the open stacks at %f, %f is still looked for and hit', (x, z) => {
  const { fight, step } = quiet();
  until(step, () => fight.openAt !== null);
  for (const bot of fight.bots) bot.alive = false;
  fight.waiting = [...level.turn.doors];
  Object.assign(fight.player, { x, z });
  const [from, before] = [fight.time, fight.bots.length];
  while (fight.bots.length === before && fight.time - from < 4) fight.step(STILL);
  expect(fight.bots.length, 'nobody came within 4 s: see watchedFrom in src/sim/arrivals.js').toBeGreaterThan(before);
  while (!fight.over && fight.time - from < 30) fight.step(STILL);
  expect(fight.over).toBe('dead');
});
