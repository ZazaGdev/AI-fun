import { describe, expect, it } from 'vitest';
import { madeUpPlayer, play } from './player.js';

const SEEDS = 200;

function season(make) {
  let full = 0;
  let fish = 0;
  const times = [];
  for (const day of [1, 2, 3]) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { state } = play(seed, day, make(seed));
      full += state.belly >= 1;
      fish += state.caught;
      times.push(state.time);
    }
  }
  return { full: full / (3 * SEEDS), fish: fish / (3 * SEEDS), times };
}

describe('made-up players, days 1 to 3', () => {
  const trying = season((seed) => madeUpPlayer(seed));

  it('takes 60 to 95 s for a day', () => {
    expect(Math.min(...trying.times)).toBeGreaterThanOrEqual(60);
    expect(Math.max(...trying.times)).toBeLessThanOrEqual(95);
  });

  it('fills the belly in half to four fifths of the days for one who tries', () => {
    expect(trying.full).toBeGreaterThanOrEqual(0.5);
    expect(trying.full).toBeLessThanOrEqual(0.8);
  });

  it('fills it in under 30 % of the days for a lazy one', () => {
    expect(season((seed) => madeUpPlayer(seed, { delay: 0.6 })).full).toBeLessThan(0.3);
  });

  it('gives one who only hammers the button a third of the fish at most', () => {
    const masher = season(() => () => ({ yaw: 0, pitch: 0, press: true }));
    expect(masher.fish).toBeLessThanOrEqual(trying.fish / 3);
  });
});
