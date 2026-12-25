import { cardLoad } from '../chrome.mjs';
import { FIRST, SEED } from './shared.mjs';

const MOST_MS = 10;
const BUSY = 20;
const ROUNDS = 3;
const PICTURES = 180;
const VIEWS = {
  'usual view': { view: { zoom: 0 } },
  'the opening': { view: { zoom: 0 }, first: FIRST },
  'closest view': { view: { zoom: 1, target: [0, 0, 1.2] } },
};

const share = () => Number(cardLoad().match(/(\d+) %/)?.[1] ?? NaN);

async function othersLoad(page) {
  const found = [];
  // While the page stands still, so that what is read is not its own work.
  await page.waitForTimeout(1200);
  for (let i = 0; i < 3; i++) {
    found.push(share());
    await page.waitForTimeout(400);
  }
  return Math.max(...found);
}

async function measure(page, spot) {
  return page.evaluate(async ({ view, first, seed, count }) => {
    const t = window.__minefield;
    t.hand(true);
    t.seed(seed);
    t.view(view);
    await t.run(0.5);
    if (first !== undefined) t.click(first);
    const times = (await t.frameTimes(count)).sort((a, b) => a - b);
    const at = (part) => times[Math.min(count - 1, Math.floor(part * count))];
    return { middle: at(0.5), high: at(0.99), worst: at(1) };
  }, { ...spot, seed: SEED, count: PICTURES });
}

export async function speed(page, out) {
  await page.evaluate(() => window.__minefield.hand(true));
  const found = {};
  for (let round = 0; round < ROUNDS; round++) {
    for (const [name, spot] of Object.entries(VIEWS)) {
      const before = await othersLoad(page);
      const times = await measure(page, spot);
      (found[name] ??= []).push({ ...times, load: before });
    }
  }
  for (const [name, rounds] of Object.entries(found)) {
    const high = rounds.map((r) => r.high).sort((a, b) => a - b)[Math.floor(ROUNDS / 2)];
    const busiest = Math.max(...rounds.map((r) => r.load));
    out.note(`${name}, ${ROUNDS} times: ${rounds.map((r) => `${r.middle.toFixed(1)} / ${r.high.toFixed(1)} ms (others on the card ${r.load} %)`).join(', ')} (middle / 99th)`);
    const title = `${name}: under ${MOST_MS} ms at the 99th percentile`;
    if (high < MOST_MS) out.expect(title, true, `${high.toFixed(1)} ms, the middle one of ${ROUNDS}`);
    else if (!(busiest <= BUSY)) out.notRun(title, `${high.toFixed(1)} ms, but others used up to ${busiest} % of the card, so it is a hint and not a measurement: run npm run check speed again when the card is free`);
    else out.expect(title, false, `${high.toFixed(1)} ms with the card free`, 'take blades away where nobody sees them first: RINGS and litter() in src/field/blade-data.js');
  }
  out.note(JSON.stringify(await page.evaluate(() => window.__minefield.stats())));
}
