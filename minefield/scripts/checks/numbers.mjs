import { distanceTo } from '../../src/things/numerals.js';
import { SIGN } from '../../src/things/sign-pose.js';
import { EVERY, frames, landed, newBoard, state, truthOf } from './shared.mjs';

const PLACES = [0, 4, 8, 36, 40, 44, 72, 76, 80];
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8];
const LEAST = 4.5;
// A plate wholly in shade is so dark that the formula's added 0.05 keeps even black on white under 4.5.
const LEAST_SHADE = 2;
const GRID = Array.from({ length: 36 * 52 }, (_, i) => [((i % 36) / 35 - 0.5) * 0.8, (Math.floor(i / 36) / 51 - 0.5) * 1.12]);

const SHAPES = DIGITS.map((digit) => GRID.map(([x, y]) => Math.min(1, Math.max(0, 0.5 + distanceTo(digit, x, y) / 0.06))));

// Means taken out, because the sun and the shade must not decide which shape wins.
function likeness(a, b) {
  const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  let both = 0;
  let one = 0;
  let other = 0;
  for (let i = 0; i < a.length; i++) {
    both += (a[i] - ma) * (b[i] - mb);
    one += (a[i] - ma) ** 2;
    other += (b[i] - mb) ** 2;
  }
  return both / Math.sqrt(one * other || 1);
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function contrast(seen, digit) {
  const distance = GRID.map(([x, y]) => distanceTo(digit, x, y));
  const ink = median(seen.filter((_, i) => distance[i] < -0.045));
  const white = median(seen.filter((_, i) => distance[i] > 0.05 && Math.abs(GRID[i][1]) < 0.45));
  return { ratio: (white + 0.05) / (ink + 0.05), own: white / Math.max(ink, 1e-5) };
}

function read({ places, points, digits }) {
  const t = window.__minefield;
  t.force(Object.fromEntries(places.map((square, i) => [square, digits[i]])));
  return t.still(20).then(async (data) => {
    const image = await createImageBitmap(await (await fetch(data)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const linear = Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    const light = (x, y) => {
      const at = (y * image.width + x) * 4;
      return 0.2126 * linear[pixels[at]] + 0.7152 * linear[pixels[at + 1]] + 0.0722 * linear[pixels[at + 2]];
    };
    const between = ([x, y]) => {
      const [ix, iy] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
      const [fx, fy] = [x - 0.5 - ix, y - 0.5 - iy];
      return (light(ix, iy) * (1 - fx) + light(ix + 1, iy) * fx) * (1 - fy) + (light(ix, iy + 1) * (1 - fx) + light(ix + 1, iy + 1) * fx) * fy;
    };
    return places.map((square) => t.plate(square, points).map(between));
  });
}

// A game in which the nine places are no mines and nothing stands closed just before them, so that all are seen bare.
function seedWithPlacesFree() {
  for (let seed = 1; seed < 4000; seed++) {
    const { mines } = truthOf(seed);
    if (PLACES.every((square) => !mines.includes(square) && !mines.includes(square + 9))) return { seed, mines };
  }
  throw new Error('No seed up to 4000 leaves the nine places free of mines: choose other PLACES in scripts/checks/numbers.mjs');
}

export async function numbers(page, out) {
  const { seed, mines } = seedWithPlacesFree();
  await newBoard(page, seed);
  await page.evaluate((squares) => {
    const t = window.__minefield;
    for (const square of [40, ...squares]) if (t.state().phase !== 'won' && !t.state().open.includes(square)) t.click(square);
  }, EVERY.filter((square) => !mines.includes(square)));
  await landed(page);
  await page.waitForTimeout(1500);
  await frames(page, 3);
  const { phase } = await state(page);
  out.expect('the game for the numbers is won, so that all nine places are bare', phase === 'won', `${phase}, seed ${seed}`, 'see scripts/checks/numbers.mjs');

  const points = GRID.map(([x, y]) => [x * SIGN.digit, y * SIGN.digit]);
  const wrong = [];
  const weakest = { sun: { ratio: Infinity }, shade: { ratio: Infinity }, own: { ratio: Infinity } };
  const lower = (kind, ratio, where) => {
    if (ratio < weakest[kind].ratio) weakest[kind] = { ratio, where };
  };
  let seen = 0;
  for (const shade of [false, true]) {
    await page.evaluate((on) => window.__minefield.shade(on), shade);
    for (let shot = 0; shot < DIGITS.length; shot++) {
      const digits = PLACES.map((_, place) => DIGITS[(place + shot) % DIGITS.length]);
      const found = await page.evaluate(read, { places: PLACES, points, digits });
      found.forEach((picture, place) => {
        const digit = digits[place];
        const fits = SHAPES.map((shape) => likeness(picture, shape));
        const best = DIGITS[fits.indexOf(Math.max(...fits))];
        const where = `${digit} on square ${PLACES[place]} ${shade ? 'in shadow' : 'in the sun'}`;
        if (best !== digit) wrong.push(`${where} reads as ${best}`);
        const { ratio, own } = contrast(picture, digit);        lower(shade ? 'shade' : 'sun', ratio, where);
        if (shade) lower('own', own, where);
        seen++;
      });
    }
  }
  await page.evaluate(() => window.__minefield.shade(false));
  out.expect('each numeral 1 to 8 at nine places, in sun and in shadow, fits its own shape best', !wrong.length && seen === 144, wrong.length ? `${wrong.length} of ${seen} wrong, such as ${wrong.slice(0, 4).join('; ')}` : `${seen} read`, 'compare the colours and the size in src/things/plates.js and the shapes in src/things/numerals.js');
  const said = ({ ratio, where }) => `weakest ${ratio.toFixed(1)} to 1, ${where}`;
  const darken = 'darken that colour in INK of src/things/plates.js';
  out.expect(`each numeral stands at least ${LEAST} to 1 against its plate in the sun`, weakest.sun.ratio >= LEAST, said(weakest.sun), darken);
  out.expect(`each numeral stands at least ${LEAST_SHADE} to 1 against its plate in shadow`, weakest.shade.ratio >= LEAST_SHADE, said(weakest.shade), darken);
  out.expect(`in shadow each plate still sends at least ${LEAST} times the light of its numeral`, weakest.own.ratio >= LEAST, said(weakest.own), darken);
}
