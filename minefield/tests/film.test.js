import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deduce } from '../scripts/film/deduce.js';
import { GAMES, MOST_SECONDS, PICTURES } from '../scripts/film/games.js';
import { blastsOf } from '../src/blast/script.js';
import { BEGINNER, createBoard } from '../src/rules/board.js';

const QUICKEST = 0.7;
const FIX = 'change the seed or the moves in scripts/film/games.js';

function play({ seed, moves }) {
  const board = createBoard({ ...BEGINNER, seed });
  const played = moves.map(([at, what, square], k) => {
    const known = k ? deduce(board) : null;
    const wasOpen = board.isOpen(square);
    const events = what === 'flag' ? board.flag(square) : board.open(square);
    return { at, what, square, known, wasOpen, events, state: board.state };
  });
  return { board, played };
}

describe('the hand of the film', () => {
  const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

  it('presses the buttons with events the game listens to', () => {
    const sent = [...source('../scripts/film/director.js').matchAll(/\bpress\('(\w+)'/g)].map(([, type]) => type);
    expect(sent.length).toBeGreaterThanOrEqual(2);
    for (const type of sent) expect(source('../src/main.js'), `send from scripts/film/director.js what src/main.js listens to, not ${type}`).toContain(`addEventListener('${type}'`);
  });
});

describe.each(Object.entries(GAMES))('the %s game of the film', (name, game) => {
  const { played, board } = play(game);
  const last = played.at(-1);

  it(`ends ${name} at its last click and not before`, () => {
    expect(last.state, FIX).toBe(name);
    expect(played.slice(0, -1).map((move) => move.state), FIX).toEqual(played.slice(0, -1).map(() => 'playing'));
  });

  it('has no click on an open square and none that does nothing', () => {
    for (const move of played) {
      expect(move.wasOpen, `the ${move.what} at ${move.at} s: ${FIX}`).toBe(false);
      expect(move.events.length, `the ${move.what} at ${move.at} s: ${FIX}`).toBeGreaterThan(0);
    }
  });

  it('opens only what the numbers prove safe and flags only what they prove to be a mine', () => {
    for (const move of played.slice(1, name === 'lost' ? -1 : undefined)) {
      const proven = move.what === 'flag' ? move.known.mines : move.known.safe;
      expect(proven.has(move.square), `the ${move.what} of ${move.square} at ${move.at} s is a guess: ${FIX}`).toBe(true);
    }
  });

  it('is never quicker than a hand and fits its own length', () => {
    const times = played.map((move) => move.at);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1], `${times[i]} s: ${FIX}`).toBeGreaterThanOrEqual(QUICKEST - 1e-9);
    expect(Math.abs(game.seconds * PICTURES - Math.round(game.seconds * PICTURES))).toBeLessThan(1e-9);
    expect(board.mines).toBe(10);
  });
});

describe('the lost game of the film', () => {
  const { played } = play(GAMES.lost);
  const mine = played.at(-1);

  it('takes three to five moves with one or two flags between the first click and the mine', () => {
    const between = played.slice(1, -1);
    expect(between.length).toBeGreaterThanOrEqual(3);
    expect(between.length).toBeLessThanOrEqual(5);
    const flags = between.filter((move) => move.what === 'flag').length;
    expect(flags).toBeGreaterThanOrEqual(1);
    expect(flags).toBeLessThanOrEqual(2);
  });

  it('ends on a guess and not on a square already proven to be a mine', () => {
    expect(mine.known.mines.has(mine.square), FIX).toBe(false);
    expect(mine.at).toBeGreaterThanOrEqual(9);
    expect(mine.at).toBeLessThanOrEqual(10);
  });

  it('keeps at least five seconds of quiet after the last blast', () => {
    const { mines } = mine.events.find((event) => event.type === 'lost');
    const blasts = blastsOf({ mines, hit: mine.square, seed: GAMES.lost.seed, start: mine.at });
    expect(GAMES.lost.seconds - blasts.at(-1).at, FIX).toBeGreaterThanOrEqual(5);
  });

  it('has the whole field in view when the mine is clicked', () => {
    const [, to, level] = GAMES.lost.zooms.at(-1) ?? [0, 0, 0];
    expect(level).toBe(0);
    expect(to).toBeLessThan(mine.at);
  });
});

describe('the won game of the film', () => {
  it('needs 14 to 20 clicks and flags and holds three seconds after the last one', () => {
    const { moves, seconds } = GAMES.won;
    expect(moves.length).toBeGreaterThanOrEqual(14);
    expect(moves.length).toBeLessThanOrEqual(20);
    expect(seconds - moves.at(-1)[0]).toBeGreaterThanOrEqual(3);
  });

  it('fits with the lost one into the whole film', () => {
    expect(GAMES.lost.seconds + GAMES.won.seconds).toBeLessThanOrEqual(MOST_SECONDS);
  });
});
