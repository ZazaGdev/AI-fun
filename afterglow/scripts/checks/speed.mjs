import { SEED } from '../../src/sim/feel.js';
import { createFight } from '../../src/sim/fight.js';
import { FIRST_TRAIN } from '../../src/sim/levels/first-train.js';
import { cardLoad, requireCard } from '../chrome.mjs';
import { shortestWin } from '../fights.mjs';
import { lookingAt } from '../moments.mjs';
import { GAME } from '../serve-frame.mjs';

const MOST_99_MS = 9;
const MOST_SINGLE_MS = 20;
const MOST_CALLS = 150;
const MOST_TRIANGLES = 700000;
const MOST_OTHERS_PERCENT = 20;
const ROUNDS = 5;
const CALM_SHARE = 0.8;
const LEAST_CALM = 2;
const PICTURES = 240;
// A second and a half from the fall, in which its pieces are made, fly and come to lie.
const HIT_PICTURES = 90;

const share = () => Number(cardLoad().match(/(\d+) %/)?.[1] ?? NaN);

async function othersLoad(page) {
  // While the page draws nothing, so that what is read is not its own work.
  await page.evaluate(() => window.__afterglow.hold(true));
  await page.waitForTimeout(800);
  const found = [share()];
  await page.waitForTimeout(300);
  found.push(share());
  return Math.max(...found);
}

function fallsOf(inputs) {
  const fight = createFight(FIRST_TRAIN, SEED);
  const falls = [];
  for (const input of inputs) {
    for (const event of fight.step(input)) {
      if (event.type !== 'fall') continue;
      const { x, z } = fight.player;
      falls.push({ step: fight.steps, time: event.time, view: { camera: lookingAt([x, 1.62, z], event.at), armed: true } });
    }
  }
  return falls;
}

const middleOf = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export async function speed({ open }, out) {
  const page = await open(`${GAME}#check`);
  await page.waitForFunction(() => window.__afterglow);
  out.note(`card: ${await requireCard(page)}`);
  const { inputs, time } = shortestWin();
  const views = {
    'from the start place': { time: time + 0.1 },
    'along the whole station': { time: time + 0.1, camera: lookingAt([11.8, 1.62, 3.4], [-6, 1, -2]) },
  };
  const falls = fallsOf(inputs);

  // The very first hit of a new page, which is the one a player sees first and which no round after it repeats.
  const firstLoad = await othersLoad(page);
  const first = await page.evaluate(([i, f, n]) => window.__afterglow.benchHit(i, f.step, f.view, f.time, n), [inputs.slice(0, falls[0].step), falls[0], HIT_PICTURES]);

  const rounds = [];
  for (let round = 0; round < ROUNDS; round++) {
    const before = await othersLoad(page);
    const found = {};
    for (const [name, view] of Object.entries(views)) {
      found[name] = await page.evaluate(([i, v, n]) => window.__afterglow.bench(i, i.length, v, n), [inputs, view, PICTURES]);
    }
    const hits = [];
    for (const fall of falls) {
      hits.push(await page.evaluate(([i, f, n]) => window.__afterglow.benchHit(i, f.step, f.view, f.time, n), [inputs.slice(0, fall.step), fall, HIT_PICTURES]));
    }
    rounds.push({ found, hits, load: Math.max(before, await othersLoad(page)) });  }

  const calm = rounds.filter((round) => round.load <= MOST_OTHERS_PERCENT);
  const loads = rounds.map((round) => `${round.load} %`).join(', ');
  const busy = `the card was free in only ${calm.length} of ${ROUNDS} rounds (others used ${loads}): run npm run check -- speed again when it is`;

  for (const name of Object.keys(views)) {
    const at = (round, part) => {
      const sorted = [...round.found[name].times].sort((a, b) => a - b);
      return sorted[Math.min(sorted.length - 1, Math.floor(part * sorted.length))];
    };
    out.note(`${name}, all fallen and the train in: ${rounds.map((round) => `${at(round, 0.5).toFixed(1)}/${at(round, 0.99).toFixed(1)} (${round.load} %)`).join(', ')} (ms middle/99th, others on the card)`);
    const title = `${name}: under ${MOST_99_MS} ms at the 99th percentile`;
    if (calm.length < LEAST_CALM) out.notRun(title, busy);
    else {
      const ms = middleOf(calm.map((round) => at(round, 0.99)));
      out.expect(title, ms < MOST_99_MS, `${ms.toFixed(2)} ms, the middle one of ${calm.length} rounds with the card free`, 'see which pass costs: src/picture/picture.js (shadows, src/picture/ao.js, city)');
    }
  }

  const worst = (round) => Math.max(...round.hits.flat());
  const told = (round) => {
    const fall = round.hits.findIndex((times) => times.includes(worst(round)));
    return `${worst(round).toFixed(1)} ms at hit ${fall + 1} picture ${round.hits[fall].indexOf(worst(round))} (${round.load} %)`;
  };
  out.note(`the first hit of a new page: slowest picture ${Math.max(...first).toFixed(1)} ms (picture ${first.indexOf(Math.max(...first))}, ${firstLoad} % others)`);
  out.note(`${falls.length} hits, ${HIT_PICTURES} pictures each, slowest per round: ${rounds.map(told).join(', ')}`);
  const title = `no picture over ${MOST_SINGLE_MS} ms around a hit, in four of five rounds`;
  if (calm.length < LEAST_CALM) out.notRun(title, busy);
  else {
    const smooth = calm.filter((round) => worst(round) <= MOST_SINGLE_MS).length;
    out.expect(title, smooth >= Math.ceil(calm.length * CALM_SHARE), `${smooth} of ${calm.length} rounds with the card free`, 'see which picture it is; advance() in src/picture/pieces.js works out the flight, what it throws away stops a picture');
  }

  const { calls, triangles, place } = rounds[0].found['along the whole station'];
  out.expect(`at most ${MOST_CALLS} draw calls`, calls <= MOST_CALLS, `${calls}, ${triangles} triangles drawn with shadows`, 'merge meshes with the kit of src/picture/build.js');
  out.expect(`the place under ${MOST_TRIANGLES} triangles`, place < MOST_TRIANGLES, `${place}`, 'fewer segments in src/picture/station/ and src/picture/city.js');
}
