import { describe, expect, it } from 'vitest';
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

  it('says nothing while the game is on', () => {
    expect(endWords(board('fresh'), 0, 0)).toEqual([]);
    expect(endWords(board('playing'), 3, 0)).toEqual([]);
  });
});
