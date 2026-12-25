import { describe, expect, it } from 'vitest';
import { SAID_AFTER, blastsOf, stillGoing } from '../src/blast/script.js';
import { endWords } from '../src/ui/words.js';

const board = (state) => ({ state, mines: 10 });

describe('the line at the end of a game', () => {
  it('says the time of the clock, in one second or in seconds', () => {
    expect(endWords(board('won'), 43, 0)).toEqual(['Cleared in 43 seconds.', 'R or the bell for a new field']);
    expect(endWords(board('won'), 1, 0)[0]).toBe('Cleared in 1 second.');
  });

  it('says how many mines went off after a lost game', () => {
    expect(endWords(board('lost'), 12, 8)).toEqual(['8 of 10 mines went off.', 'R or the bell for a new field']);
  });

  it('keeps the line of a lost game back until the last mine has gone off', () => {
    const blasts = blastsOf({ mines: [3, 11, 40, 66], hit: 40, seed: 7, start: 10 });
    const last = blasts.at(-1).at;
    for (const now of [10, last - 0.01, last, last + SAID_AFTER - 0.01]) expect(endWords(board('lost'), 12, 4, stillGoing(blasts, now))).toEqual([]);
    expect(endWords(board('lost'), 12, 4, stillGoing(blasts, last + SAID_AFTER))[0]).toBe('4 of 10 mines went off.');
    expect(SAID_AFTER).toBeLessThan(1.5);
  });

  it('says nothing while the game is on', () => {
    expect(endWords(board('fresh'), 0, 0)).toEqual([]);
    expect(endWords(board('playing'), 3, 0)).toEqual([]);
  });
});
