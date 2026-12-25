import { FIRST, SEED, click, landed, newBoard, state, truthOf } from './shared.mjs';

const MOMENTS = 20;
const APART = 0.5;
const LEAST = 25;

function redIn(squares) {
  const t = window.__minefield;
  return t.shoot(0.5, 1 / 30).then(async (data) => {
    const image = await createImageBitmap(await (await fetch(data)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const scale = image.width / innerWidth;
    return squares.map((square) => {
      const [left] = t.screen(square, -0.1, 0, 0);
      const [right] = t.screen(square, 0.1, 0, 0);
      const [, top] = t.screen(square, 0, -0.29, 0);
      const [, bottom] = t.screen(square, 0, 0.29, 0);
      const pixels = context.getImageData(left * scale, top * scale, (right - left) * scale, (bottom - top) * scale).data;
      let red = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 70 && pixels[i] > 2.3 * pixels[i + 1] && pixels[i] > 2.3 * pixels[i + 2]) red++;
      return red;
    });
  });
}

export async function flags(page, out) {
  await newBoard(page, SEED);
  await click(page, FIRST);
  await landed(page);
  const { mines } = truthOf(SEED);
  for (const square of mines) await click(page, square, 'right');
  const flagged = (await state(page)).flagged;
  // A closed square without a flag, so that red in the grass or on a sign could not pass for a flag.
  const bare = Array.from({ length: 81 }, (_, i) => i).find((i) => !mines.includes(i) && !(i === FIRST) && ![i - 1, i + 1, i - 9, i + 9].some((n) => mines.includes(n)));
  await page.evaluate(() => window.__minefield.hand(true));

  const faint = [];
  let fewest = Infinity;
  let other = 0;
  for (let moment = 0; moment < MOMENTS; moment++) {
    const red = await page.evaluate(redIn, [...flagged, bare]);
    other = Math.max(other, red.pop());
    red.forEach((count, k) => {
      fewest = Math.min(fewest, count);
      if (count < LEAST) faint.push(`square ${flagged[k]} at ${((moment + 1) * APART).toFixed(1)} s: ${count} red points`);
    });
  }
  await page.evaluate(() => window.__minefield.hand(false));
  out.expect(`${flagged.length} flags show red in the middle third of their squares at ${MOMENTS} moments of ${MOMENTS * APART} s of wind`, flagged.length === mines.length && !faint.length, faint.length ? `${faint.length} times not, such as ${faint.slice(0, 3).join('; ')}` : `fewest ${fewest} red points`, 'see flagAt() in src/things/flag-pose.js and the cloth in src/things/flags.js and flag-look.js');
  out.expect('a square without a flag shows no such red', other < LEAST / 3, `${other} red points on square ${bare}`, 'raise the red test in scripts/checks/flags.mjs until only the cloth passes it');
}
