import { FLAG, PLATE } from '../../src/play/pick.js';
import { EVERY, FIRST, SEED, click, frames, hover, landed, newBoard, same, screenOf, state, truthOf } from './shared.mjs';

const MOST_WRONG = 8;
// Of 405 points with a flag on every closed square: more than this and flags take clicks that are not theirs.
const MOST_BEHIND = 30;
const FIX = 'compare squareUnder() in src/main.js and pick() in src/play/pick.js with the camera';
const points = (corner) => [[0, 0], [-corner, -corner], [corner, -corner], [-corner, corner], [corner, corner]];
const CLOSED = points(0.24);
// Nearer the middle, because the closed sod in front of an open square really does hide its first centimetres.
const OPEN = points(0.18);

const list = (wrong) => (wrong.length ? `${wrong.length} wrong, such as ${wrong.slice(0, 3).join('; ')}` : '');

async function everyPointFlags(page, out) {
  await newBoard(page);
  const wrong = [];
  let clicks = 0;
  for (const square of EVERY) {
    for (const [dx, dz] of CLOSED) {
      if (wrong.length >= MOST_WRONG) break;
      const at = await screenOf(page, square, dx, dz);
      await page.mouse.click(...at, { button: 'right' });
      const on = (await state(page)).flagged;
      await page.mouse.click(...at, { button: 'right' });
      const off = (await state(page)).flagged;
      clicks += 2;
      if (same(on, [square]) && !off.length) continue;
      wrong.push(`square ${square} at ${dx}, ${dz}: flagged [${on}], then [${off}]`);
      await newBoard(page);
    }
  }
  out.expect('81 squares at the middle and four corners: a right click there flags that square and takes the flag back', !wrong.length && clicks === 810, list(wrong) || `${clicks} clicks`, FIX);
}

async function inFrontOfThings(page, out) {
  await newBoard(page);
  await click(page, FIRST);
  await landed(page);
  const { open } = await state(page);
  const { board } = truthOf(SEED);
  const closed = EVERY.filter((square) => !open.includes(square));
  for (const square of closed) await click(page, square, 'right');
  const { flagged } = await state(page);
  out.expect('every closed square takes a flag', same(flagged, closed), `${flagged.length} flags on ${closed.length} closed squares`, FIX);
  await frames(page, 5);

  const wrong = [];
  let behind = 0;
  for (const square of EVERY) {
    for (const [dx, dz] of open.includes(square) ? OPEN : CLOSED) {
      if (wrong.length >= MOST_WRONG) break;
      const hit = await hover(page, square, dx, dz);
      if (hit === square) continue;
      // A flag may really stand before a corner of the square behind it: then the point must be free once it is gone.
      if (closed.includes(hit)) {
        await click(page, hit, 'right');
        const freed = await hover(page, square, dx, dz);
        await click(page, hit, 'right');
        if (freed === square) {
          behind++;
          continue;
        }
      }
      wrong.push(`${open.includes(square) ? 'open' : 'closed'} square ${square} at ${dx}, ${dz} hits ${hit}`);
    }
  }
  out.expect(`with ${closed.length} flags and the plates in front, the same points still hit their square`, !wrong.length && behind <= MOST_BEHIND, list(wrong) || `${behind} of them lie behind a flag`, FIX);

  const plates = open.filter((square) => board.numberAt(square) > 0);
  const missed = [];
  for (const square of plates) {
    const hit = await hover(page, square, 0, 0.012, PLATE.up - 0.004);
    if (hit !== square) missed.push(`plate of ${square} hits ${hit}`);
  }
  out.expect('a point on a plate counts for its own square', plates.length > 0 && !missed.length, list(missed) || `${plates.length} plates`, FIX);

  const cloth = [];
  for (const square of closed) {
    await click(page, square, 'right', FLAG.cloth.dx, FLAG.cloth.dz, FLAG.cloth.up);
    const after = (await state(page)).flagged;
    if (after.includes(square) || after.length !== closed.length - 1) cloth.push(`flag of ${square}: ${closed.length - after.length} flags went`);
    for (const other of closed.filter((i) => !after.includes(i))) await click(page, other, 'right');
    if (cloth.length >= MOST_WRONG) break;
  }
  out.expect('a right click on a flag\'s cloth takes that flag', !cloth.length, list(cloth) || `${closed.length} flags`, FIX);
}

async function afterZoom(page, out) {
  await newBoard(page);
  const [x, y] = await screenOf(page, 30);
  await page.mouse.move(x, y);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(1200);
  const { width, height } = page.viewportSize();
  const wrong = [];
  let seen = 0;
  for (const square of EVERY) {
    const [sx, sy] = await screenOf(page, square);
    if (sx < 20 || sy < 20 || sx > width - 20 || sy > height - 20) continue;
    seen++;
    const hit = await hover(page, square);
    if (hit !== square) wrong.push(`square ${square} hits ${hit}`);
  }
  out.expect('after zooming with the wheel a square is still hit where it is seen', seen >= 9 && !wrong.length, list(wrong) || `${seen} squares in view`, FIX);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 100);
  await page.waitForTimeout(800);
}

export async function squares(page, out) {
  await everyPointFlags(page, out);
  await inFrontOfThings(page, out);
  await afterZoom(page, out);
}
