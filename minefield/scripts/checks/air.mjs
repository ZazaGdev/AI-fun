import { FIRST, SEED, truthOf } from './shared.mjs';

const HIT_AT = 0.6;
const FIX = 'see src/blast/air/: source.js puts the matter in, sim.js moves and counts it, grid.js says when it stops';
const PICTURE = 1 / 30;

async function lose(page, { moments, only = null, cells = false }) {
  return page.evaluate(async ({ seed, first, mine, moments, only, cells, hit, picture }) => {
    const t = window.__minefield;
    t.hand(true);
    t.seed(seed);
    t.airOnly(only);
    t.view({ zoom: 0 });
    await t.run(0.1);
    t.click(first);
    await t.run(1.5, picture);
    t.click(mine);
    const [x, z] = t.place(mine);
    const found = [];
    let at = 0;
    for (const moment of moments) {
      await t.run(hit + moment - at, picture);
      at = hit + moment;
      const { slice, ...counted } = await t.air(x, z);
      found.push({ ...counted, slice: cells ? slice : null, drawn: t.airDrawn() });
    }
    return found;
  }, { seed: SEED, first: FIRST, mine: truthOf(SEED).mines[0], moments, only, cells, hit: HIT_AT, picture: PICTURE });
}

function differ(a, b) {
  let sum = 0;
  let cells = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] < 0.02 && b[i] < 0.02) continue;
    sum += Math.abs(Math.min(1, a[i]) - Math.min(1, b[i])) * 255;
    cells++;
  }
  return { mean: cells ? sum / cells : Infinity, cells };
}

export async function air(page, out) {
  const [early, second, late] = await lose(page, { moments: [0.5, 1, 2], only: 1 });
  out.expect('the air holds dust and earth after a blast, and no broken numbers', early.drawn && early.dust > 50 && early.earth > 50 && !early.bad && !late.bad, `${early.dust.toFixed(0)} dust, ${early.earth.toFixed(0)} earth, ${late.bad} broken`, FIX);
  out.expect('nothing moves down through the floor', Math.max(early.down, second.down, late.down) === 0, `${Math.max(early.down, second.down, late.down)} m/s`, FIX);
  const change = (late.dust - early.dust) / early.dust;
  out.expect('the dust of one blast weighs the same at 0.5 s and at 2 s, within 10 %', Math.abs(change) < 0.1, `${early.dust.toFixed(0)} and ${late.dust.toFixed(0)}, ${(change * 100).toFixed(1)} %`, FIX);
  out.expect('the top of the dust of one blast lies between 1.2 and 3 m at 1 s', second.top > 1.2 && second.top < 3, `${second.top.toFixed(2)} m`, FIX);
  out.expect('its front on the ground lies between 1 and 2.2 m from the middle at 1 s', second.front > 1 && second.front < 2.2, `${second.front.toFixed(2)} m`, FIX);

  const [once] = await lose(page, { moments: [2], cells: true });
  const [again] = await lose(page, { moments: [2], cells: true });
  const { mean, cells } = differ(once.slice, again.slice);
  out.expect('the same seed and second give the same air twice', once.steps === again.steps && mean < 1, `${once.steps} and ${again.steps} steps, ${mean.toFixed(3)} of 255 apart over ${cells} cells`, 'take everything in the air from the steps since the first blast, never from the clock or from the number of pictures');

  const restarted = await page.evaluate(async ({ picture }) => {
    const t = window.__minefield;
    t.seed(1);
    await t.run(picture, picture);
    const { dust, earth } = await t.air(0, 0);
    return { dust, earth, drawn: t.airDrawn() };
  }, { picture: PICTURE });
  out.expect('after R the box is empty in the next picture', !restarted.dust && !restarted.earth && !restarted.drawn, `${restarted.dust} dust, ${restarted.earth} earth, ${restarted.drawn ? 'drawn' : 'not drawn'}`, 'see update() in src/blast/air/air.js and clear() in sim.js');

  // Counted from 5 s after the click, because the last mine has gone off by then.
  const [ended, later] = await lose(page, { moments: [5 + 15, 5 + 16] });
  out.expect('15 s after the last blast the air has stopped and draws nothing', !ended.drawn && !later.drawn && ended.steps === later.steps && ended.steps > 0, `${ended.steps} and ${later.steps} steps, ${later.drawn ? 'drawn' : 'not drawn'}`, FIX);
  await page.evaluate(() => window.__minefield.airOnly(null));
}
