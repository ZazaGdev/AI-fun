import { SIGN } from '../../src/things/sign-pose.js';
import { gridOf, inkAndGround, lightAt, reader } from './reading.mjs';
import { EVERY, frames, landed, newBoard, state, truthOf } from './shared.mjs';

const PLACES = [0, 4, 8, 36, 40, 44, 72, 76, 80];
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8];
const LEAST = 4.5;
// A plate wholly in shade is so dark that the formula's added 0.05 keeps even black on white under 4.5.
const LEAST_SHADE = 2;
const GRID = gridOf(0.8, 1.12);
const read = reader(GRID, DIGITS);

function contrast(seen, digit) {
  const { ink, ground } = inkAndGround(seen, GRID, digit, 0.45);
  return { ratio: (ground + 0.05) / (ink + 0.05), own: ground / Math.max(ink, 1e-5) };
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
      await page.evaluate((wanted) => window.__minefield.force(wanted), Object.fromEntries(PLACES.map((square, i) => [square, digits[i]])));
      const found = await lightAt(page, 'plate', PLACES.map((square) => [square, points]));
      found.forEach((picture, place) => {
        const digit = digits[place];
        const best = read(picture);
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
