import { HIT_AT, LAST_BY } from '../../src/blast/script.js';
import { FIRST, SEED, frames, newBoard, state, truthOf } from './shared.mjs';

const RESTARTS = [0.3, 0.7, 2, 4];
const MOST_RESTART_MS = 300;
// Compared in squares of 8 pixels, because the film grain is new in every picture.
const BLOCK = 8;
const AT = 12;
const SETTLE = 64;
// 32 offsets of the smoothing and 12 of the shading.
const ROUND = 96;
const MOST_APART = 0.5;

const FIX = 'see restart() in src/play/stage.js and the update() of everything a blast moves, called from draw() in src/main.js';

const lose = (page, mine) => page.evaluate(([first, square]) => {
  const t = window.__minefield;
  t.click(first);
  const { now } = t.state();
  t.click(square);
  return now;
}, [FIRST, mine]);

async function order(page, out) {
  const { mines } = truthOf(SEED);
  await newBoard(page);
  const clicked = await lose(page, mines[0]);
  const { blasts } = await state(page);
  const squares = blasts.map(([square]) => square);
  const moments = blasts.map(([, at]) => at - clicked);
  const inOrder = moments.every((at, i) => !i || at >= moments[i - 1]);
  out.expect('a lost game goes through the mines of the board, each once, the one clicked first and the others after it in time', [...squares].sort((a, b) => a - b).join() === [...mines].sort((a, b) => a - b).join() && squares[0] === mines[0] && inOrder && Math.abs(moments[0] - HIT_AT) < 0.05 && moments.at(-1) <= LAST_BY, `${squares.length} blasts from ${moments[0]?.toFixed(2)} to ${moments.at(-1)?.toFixed(2)} s`, 'see blastsOf() in src/blast/script.js');
}

async function restarts(page, out) {
  const { mines } = truthOf(SEED);
  await newBoard(page);
  const rest = await page.evaluate(() => window.__minefield.eyePlace());
  for (const seconds of RESTARTS) {
    await newBoard(page);
    const clicked = await lose(page, mines[0]);
    await page.waitForFunction((at) => window.__minefield.state().now >= at, clicked + HIT_AT + seconds);
    const before = (await state(page)).thrown;
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__minefield.state().restartMs !== null, null, { timeout: 5000 }).catch(() => {});
    await frames(page, 3);
    const now = await state(page);
    const eye = await page.evaluate(() => window.__minefield.eyePlace());
    const moved = Math.hypot(...eye.map((value, i) => value - rest[i]));
    const { craters, pieces, clouds } = now.thrown;
    out.expect(`R ${seconds} s after the first blast gives a whole field within ${MOST_RESTART_MS} ms: no crater, no smoke, nothing flying, the camera at rest`, before.craters > 0 && now.restartMs !== null && now.restartMs < MOST_RESTART_MS && !craters && !pieces && !clouds && !now.blasts.length && !now.inAir && !now.open.length && moved < 1e-6, `${now.restartMs?.toFixed(1) ?? 'no picture'} ms, ${craters} craters, ${pieces} pieces, ${clouds} clouds, ${now.inAir} in the air, eye ${moved.toFixed(4)} m off`, FIX);
  }
}

// On a page loaded anew, because the grass sways by the game's own clock, which a new field does not set back.
async function picture(page) {
  await page.reload();
  await page.waitForFunction(() => window.__minefield?.ready);
  return page.evaluate(async ({ seed, first, mine, at, block, settle, round }) => {
    const t = window.__minefield;
    t.hand(true);
    await t.run(at - t.state().now);
    t.seed(seed);
    t.click(first);
    await t.run(1.5);
    t.click(mine);
    await t.run(2);
    // To the same place in the round first, because the smoothing of edges and the shading go round with the pictures
    // drawn since the load, and waiting longer does not bring two places together.
    await t.still((round - (t.stats().pictures % round)) % round);
    const image = await createImageBitmap(await (await fetch(await t.still(settle))).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const across = Math.floor(image.width / block);
    const means = new Array(across * Math.floor(image.height / block) * 3).fill(0);
    for (let y = 0; y < Math.floor(image.height / block) * block; y++) {
      for (let x = 0; x < across * block; x++) {
        const to = (Math.floor(y / block) * across + Math.floor(x / block)) * 3;
        for (let c = 0; c < 3; c++) means[to + c] += data[(y * image.width + x) * 4 + c] / block ** 2;
      }
    }
    return { means, scale: t.stats().scale };
  }, { seed: SEED, first: FIRST, mine: truthOf(SEED).mines[0], at: AT, block: BLOCK, settle: SETTLE, round: ROUND });
}

export async function lostGame(page, out) {
  await order(page, out);
  await restarts(page, out);
  const [once, again] = [await picture(page), await picture(page)];
  const mean = once.means.reduce((sum, value, i) => sum + Math.abs(value - again.means[i]), 0) / once.means.length;
  out.expect('the same seed and second of a lost game give the same picture twice', once.means.length > 0 && mean < MOST_APART,`${mean.toFixed(3)} of 255 apart on average, drawn at ${once.scale} and ${again.scale} of the full size`, 'take everything that moves from the game\'s clock and the seed, never from the time of day or Math.random()');
}
