import { BEGINNER, createBoard } from '../../src/rules/board.js';
import { SQUARES } from '../../src/field/layout.js';

export const EVERY = Array.from({ length: SQUARES }, (_, i) => i);
export const FIRST = 40;
export const SEED = 7;

export function report(part) {
  const lines = [];
  const counts = { failed: 0, notRun: 0 };
  return {
    lines,
    counts,
    expect(name, good, got = '', fix = '') {
      if (!good) counts.failed++;
      const found = got === '' ? '' : `: ${got}`;
      lines.push(`${good ? 'ok  ' : 'FAIL'} ${part}: ${name}${found}${good || !fix ? '' : `. Fix: ${fix}`}`);
    },
    notRun(name, why) {
      counts.notRun++;
      lines.push(`--   ${part}: ${name}: NOT RUN, ${why}`);
    },
    note: (text) => lines.push(`     ${part}: ${text}`),
  };
}

export const state = (page) => page.evaluate(() => window.__minefield.state());

export const screenOf = (page, square, dx = 0, dz = 0, up = 0) => page.evaluate((a) => window.__minefield.screen(...a), [square, dx, dz, up]);

export const frames = (page, count = 2) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done());
  step();
}), count);

export async function click(page, square, button = 'left', dx = 0, dz = 0, up = 0) {
  const [x, y] = await screenOf(page, square, dx, dz, up);
  await page.mouse.click(x, y, { button });
}

// The hovered square is taken from the same ray as a click, so it says what a click would hit without playing it.
export async function hover(page, square, dx = 0, dz = 0, up = 0) {
  const [x, y] = await screenOf(page, square, dx, dz, up);
  await page.mouse.move(x, y);
  await frames(page);
  return (await state(page)).hover;
}

export async function newBoard(page, seed = SEED) {
  await page.evaluate((value) => window.__minefield.seed(value), seed);
  await frames(page, 3);
}

export const landed = (page) => page.waitForFunction(() => window.__minefield.state().inAir === 0);

// Where the mines lie, asked of a second board from the same seed and first click, because the page tells it only
// when the game is over.
export function truthOf(seed, first = FIRST) {
  const replay = () => {
    const board = createBoard({ ...BEGINNER, seed });
    board.open(first);
    return board;
  };
  const spent = replay();
  for (const square of EVERY) if (spent.state === 'playing') spent.open(square);
  return { mines: EVERY.filter((square) => spent.isMine(square)), board: replay() };
}

export const same = (a, b) => a.length === b.length && [...a].sort((x, y) => x - y).every((value, i) => value === [...b].sort((x, y) => x - y)[i]);
