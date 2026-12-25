import { LAST_BY } from '../../src/blast/script.js';
import { SHAKES_FOR } from '../../src/blast/shake.js';
import { DRUM } from '../../src/things/board-place.js';
import { digitsOf } from '../../src/things/counter.js';
import { SIGNS } from '../../src/things/numerals.js';
import { gridOf, inkAndGround, lightAt, reader } from './reading.mjs';
import { EVERY, FIRST, SEED, newBoard, state, truthOf } from './shared.mjs';

const LEAST = 4.5;
const GRID = gridOf(0.72, 1.12);
const read = reader(GRID, SIGNS.map((_, sign) => sign));
const POINTS = GRID.map(([x, y]) => [x * DRUM.face, y * DRUM.face]);
const WINDOWS = [0, 1].flatMap((counter) => [0, 1, 2].map((window) => [counter, window, POINTS]));
const FIX = 'see src/things/board.js and counter.js, and the paint of the drums in src/things/board-look.js';

async function both(page, out, when) {
  await page.evaluate(() => window.__minefield.run(1));
  const { counter, seconds, phase } = await state(page);
  const wanted = [...digitsOf(counter), ...digitsOf(seconds)];
  const seen = await lightAt(page, 'drum', WINDOWS);
  const found = seen.map((picture) => read(picture.map((light) => -light)));
  const said = (list) => `${list.slice(0, 3).map((sign) => SIGNS[sign]).join('')} and ${list.slice(3).map((sign) => SIGNS[sign]).join('')}`;
  out.expect(`the counters show what the game says ${when}`, found.join() === wanted.join(), `read ${said(found)}, the game (${phase}) has ${said(wanted)}`, FIX);
  const ratios = seen.map((picture, i) => {
    const { ink, ground } = inkAndGround(picture, GRID, wanted[i], 0.5);
    return (ink + 0.05) / (ground + 0.05);
  });
  out.expect(`each numeral of the counters stands at least ${LEAST} to 1 against its drum ${when}`, Math.min(...ratios) >= LEAST, `weakest ${Math.min(...ratios).toFixed(1)} to 1`, FIX);
}

const clickAll = (page, squares, button) => page.evaluate(({ squares, button }) => {
  for (const square of squares) window.__minefield.click(square, button);
}, { squares, button });

export async function counters(page, out) {
  const { mines } = truthOf(SEED);
  await newBoard(page, SEED);
  await clickAll(page, [FIRST], 0);
  await page.evaluate(() => window.__minefield.run(3.2));
  const safe = EVERY.filter((square) => !mines.includes(square));
  await page.evaluate((squares) => {
    const t = window.__minefield;
    for (const square of squares) if (t.state().phase === 'playing' && !t.state().open.includes(square)) t.click(square);
  }, safe);
  await both(page, out, 'after a won game');

  await newBoard(page, SEED);
  await clickAll(page, [FIRST], 0);
  await page.evaluate(() => window.__minefield.run(12.4));
  const closed = await page.evaluate(() => Array.from({ length: 81 }, (_, i) => i).filter((i) => !window.__minefield.state().open.includes(i)));
  await clickAll(page, closed.filter((square) => !mines.includes(square)).slice(0, 12), 2);
  await clickAll(page, [mines[0]], 0);
  // Past the last mine, because the picture shakes until then and the places to read are worked out for a camera at rest.
  await page.evaluate((seconds) => window.__minefield.run(seconds), LAST_BY + SHAKES_FOR);
  await both(page, out, 'after a lost game with two flags more than mines');
}
