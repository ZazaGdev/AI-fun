import { describe, expect, it } from 'vitest';
import { BEGINNER, createBoard } from '../src/rules/board.js';
import { CELL, centreOf } from '../src/field/layout.js';
import { GAP, HIT_AT, LAST_BY, OTHERS_FROM, RING_SPEED, THROWN, apexOf, blastsOf, fingersOf } from '../src/blast/script.js';

const START = 12.5;

function lostGame(seed, count = BEGINNER.mines) {
  const board = createBoard({ ...BEGINNER, mines: count, seed });
  board.open(40);
  for (let square = 0; square < 81 && board.state === 'playing'; square++) {
    const events = board.open(square);
    const lost = events.find((event) => event.type === 'lost');
    if (lost) return { seed, hit: lost.at, mines: lost.mines };
  }
  return null;
}

const games = [];
for (let seed = 1; seed <= 40; seed++) {
  for (const count of [1, 2, 3, 5, 10]) {
    const game = lostGame(seed, count);
    if (game) games.push(game);
  }
}

describe('the order of the blasts', () => {
  it('is asked of enough games to mean something', () => {
    expect(games.length).toBeGreaterThan(100);
  });

  it('gives each mine once, the hit one first at 0.6 s and the others from 1.7 s on', () => {
    for (const { seed, hit, mines } of games) {
      const blasts = blastsOf({ mines, hit, seed, start: START });
      expect(blasts.map((blast) => blast.square).sort((a, b) => a - b)).toEqual([...mines].sort((a, b) => a - b));
      expect(blasts[0].square).toBe(hit);
      expect(blasts[0].at).toBeCloseTo(START + HIT_AT, 9);
      if (blasts.length > 1) expect(blasts[1].at).toBeCloseTo(START + OTHERS_FROM, 9);
    }
  });

  it('leaves gaps of 0.15 to 0.5 s, shorter towards the end, and is over before 5 s', () => {
    for (const { seed, hit, mines } of games) {
      const times = blastsOf({ mines, hit, seed, start: 0 }).map((blast) => blast.at);
      for (let i = 2; i < times.length; i++) {
        const gap = times[i] - times[i - 1];
        expect(gap).toBeGreaterThanOrEqual(GAP.narrowest - 1e-9);
        expect(gap).toBeLessThanOrEqual(GAP.widest + 1e-9);
      }
      expect(times.at(-1)).toBeLessThan(LAST_BY);
      if (times.length === 10) {
        const gaps = times.slice(2).map((time, i) => time - times[i + 1]);
        expect((gaps[0] + gaps[1] + gaps[2]) / 3).toBeGreaterThan((gaps.at(-1) + gaps.at(-2) + gaps.at(-3)) / 3 + 0.1);
      }
    }
  });

  it('runs outwards from the hit mine, with only a little disorder', () => {
    for (const { seed, hit, mines } of games) {
      const [hx, hz] = centreOf(hit);
      const far = blastsOf({ mines, hit, seed, start: 0 }).slice(1).map(({ square }) => {
        const [x, z] = centreOf(square);
        return Math.hypot(x - hx, z - hz);
      });
      for (let i = 1; i < far.length; i++) expect(far[i]).toBeGreaterThan(far[i - 1] - 1.4 * CELL);
    }
  });

  it('throws the hit sod at 0.25 s and tears the others as the ring passes them', () => {
    for (const { seed, hit, mines } of games) {
      const [first, ...others] = blastsOf({ mines, hit, seed, start: 0 });
      expect(first.torn).toBeCloseTo(THROWN, 9);
      for (const blast of others) {
        const far = Math.hypot(blast.x - first.x, blast.z - first.z);
        expect(blast.torn).toBeCloseTo(HIT_AT + far / RING_SPEED, 9);
        expect(blast.at - blast.torn).toBeGreaterThan(0.8);
      }
    }
  });

  it('gives each blast 7 to 11 fingers, uneven round the circle, that end 1.5 to 4 m up', () => {
    const deg = 180 / Math.PI;
    let counts = 0;
    for (const { seed, hit, mines } of games.slice(0, 60)) {
      for (const { square, fingers } of blastsOf({ mines, hit, seed, start: 0 })) {
        expect(fingers).toEqual(fingersOf(seed, square));
        expect(fingers.length).toBeGreaterThanOrEqual(7);
        expect(fingers.length).toBeLessThanOrEqual(11);
        counts |= 1 << fingers.length;
        for (const finger of fingers) {
          expect(finger.lean * deg).toBeGreaterThanOrEqual(8);
          expect(finger.lean * deg).toBeLessThanOrEqual(35);
          expect(finger.width).toBeGreaterThanOrEqual(0.06);
          expect(finger.width).toBeLessThanOrEqual(0.16);
          expect(finger.speed).toBeGreaterThanOrEqual(7);
          expect(finger.speed).toBeLessThanOrEqual(11);
          expect(finger.reach).toBeGreaterThanOrEqual(1.5);
          expect(finger.reach).toBeLessThanOrEqual(4);
          expect(apexOf(finger.speed * Math.cos(finger.lean), finger.drag)).toBeCloseTo(finger.reach, 3);
        }
        const headings = fingers.map((finger) => ((finger.heading % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
        const gaps = headings.map((heading, i) => ((headings[(i + 1) % headings.length] - heading + 2 * Math.PI) % (2 * Math.PI)));
        const even = (2 * Math.PI) / fingers.length;
        expect(Math.max(...gaps)).toBeLessThan(2.4 * even);
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.08);
      }
    }
    expect(counts.toString(2).split('1').length - 1).toBeGreaterThanOrEqual(5);
  });

  it('is the same for the same seed and first place', () => {
    const { seed, hit, mines } = games.at(-1);
    expect(blastsOf({ mines, hit, seed, start: 3 })).toEqual(blastsOf({ mines, hit, seed, start: 3 }));
    expect(blastsOf({ mines, hit, seed: seed + 1, start: 3 })).not.toEqual(blastsOf({ mines, hit, seed, start: 3 }));
  });
});
