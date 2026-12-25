import { cardLoad } from '../chrome.mjs';
import { FIRST, SEED, truthOf } from './shared.mjs';

const MOST_MS = 12;
// The middle too, because a picture that is slow every time can pass the limit for the slowest ones and still eat its reserve.
const MOST_MIDDLE = 9;
const BUSY = 20;
const ROUNDS = 5;
const PICTURES = 180;
const VIEWS = {
  'usual view': { view: { zoom: 0 } },
  'the opening': { view: { zoom: 0 }, first: FIRST },
  'closest view': { view: { zoom: 1, target: [0, 0, 1.2] } },
  'half played with ten flags and the plates': { view: { zoom: 0 }, first: FIRST, flags: truthOf(SEED).mines },
  // Its own limits, because a blast may cost more than playing; no middle, because only the worst pictures matter there.
  'a lost game, from the click to 6 s after it': { view: { zoom: 0 }, first: FIRST, mine: truthOf(SEED).mines[0], count: 360, limits: [['high', 18, 'at the 99th percentile']] },
};
const PLAYING = [['middle', MOST_MIDDLE, 'in the middle'], ['high', MOST_MS, 'at the 99th percentile']];

const share = () => Number(cardLoad().match(/(\d+) %/)?.[1] ?? NaN);

async function othersLoad(page) {
  const found = [];
  // While the page stands still, so that what is read is not its own work.
  await page.waitForTimeout(800);
  for (let i = 0; i < 2; i++) {
    found.push(share());
    await page.waitForTimeout(300);
  }
  return Math.max(...found);
}

async function measure(page, spot) {
  return page.evaluate(async ({ view, first, flags, mine, seed, count }) => {
    const t = window.__minefield;
    t.hand(true);
    t.seed(seed);
    t.view(view);
    await t.run(0.5);
    if (first !== undefined) t.click(first);
    if (flags) {
      await t.run(1.5);
      for (const square of flags) t.click(square, 2);
      await t.run(2.6);
    }
    if (mine !== undefined) {
      await t.run(1.5);
      t.click(mine);
    }
    const times = (await t.frameTimes(count)).sort((a, b) => a - b);
    const at = (part) => times[Math.min(count - 1, Math.floor(part * count))];
    return { middle: at(0.5), high: at(0.99), worst: at(1), triangles: t.stats().triangles };
  }, { count: PICTURES, ...spot, seed: SEED });
}

const middleOf = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export async function speed(page, out) {
  await page.evaluate(() => window.__minefield.hand(true));
  const found = {};
  for (let round = 0; round < ROUNDS; round++) {
    for (const [name, spot] of Object.entries(VIEWS)) {
      const before = await othersLoad(page);
      const times = await measure(page, spot);
      (found[name] ??= []).push({ ...times, load: Math.max(before, await othersLoad(page)) });
    }
  }
  for (const [name, rounds] of Object.entries(found)) {
    out.note(`${name}, ${ROUNDS} times: ${rounds.map((r) => `${r.middle.toFixed(1)}/${r.high.toFixed(1)} (${r.load} %)`).join(', ')} (middle/99th ms, others on the card), ${(rounds[0].triangles / 1e6).toFixed(2)} million triangles`);
    // Only the rounds with a free card are a measurement, but a time within the limit beside others' work holds too.
    const calm = rounds.filter((r) => r.load <= BUSY);
    const judged = calm.length >= 2 ? calm : rounds;
    const how = `the middle one of ${judged.length} ${judged === calm ? 'rounds with the card free' : 'rounds'}`;
    for (const [at, most, what] of VIEWS[name].limits ?? PLAYING) {
      const title = `${name}: under ${most} ms ${what}`;
      const ms = middleOf(judged.map((r) => r[at]));
      const got = `${ms.toFixed(1)} ms, ${how}`;
      if (ms < most) out.expect(title, true, got);
      else if (judged !== calm) out.notRun(title, `${got}, but others used up to ${Math.max(...rounds.map((r) => r.load))} % of the card, so it is a hint and not a measurement: run npm run check speed again when the card is free`);
      else out.expect(title, false, got, 'take blades away where nobody sees them first: RINGS and litter() in src/field/blade-data.js');
    }
  }
  out.note(JSON.stringify(await page.evaluate(() => window.__minefield.stats())));
}
