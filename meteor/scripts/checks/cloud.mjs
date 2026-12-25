import { boxAt, sinceAt } from '../../src/cloud/grid.js';
import { headShape } from '../../src/cloud/shape.js';
import { HIT_POINT } from '../../src/event/script.js';
import { report } from './report.mjs';

// A tenth of a thousandth: far below what the march draws.
const EMPTY = 0.0001;

// The bounds must shut out two clouds that went wrong: one torn (629 and 702 m at 81 and 121 s, filled 0.59 and 0.20) and one trimmed to a fist of 280 m.
const HEAD = [
  { time: 36 }, { time: 40, wide: [320, 420] }, { time: 45 }, { time: 48 },
  { time: 51, wide: [400, 520], top: [350, 430] }, { time: 54 }, { time: 57 }, { time: 60 }, { time: 70 },
  { time: 81, wide: [420, 540], top: [470, 580] },
  { time: 121, wide: [0, 660], free: true },
];
// The probe sees every fourth cell, so one sample more or less at the rim is already some 4 %.
const SHRINK = 0.04;
const FILLED = 0.85;
const within = (value, [low, high]) => value >= low && value <= high;

async function head(page) {
  const said = [];
  let ok = true;
  let before = 0;
  for (const want of HEAD) {
    const { slice, steps } = await page.evaluate(async (goal) => {
      const t = window.__meteor;
      t.pause();
      if (t.clock.stepped > goal) t.restart();
      await t.runTo(goal);
      const found = await t.cloud.probe();
      return { slice: Array.from(found.slice), steps: found.steps };
    }, want.time);
    const { cell, origin } = boxAt(sinceAt(steps));
    const { wide, top, filled } = headShape({ slice, cell, origin, ground: HIT_POINT[1] });
    const fell = !want.free && wide < before * (1 - SHRINK);
    ok &&= !fell && (!want.wide || within(wide, want.wide)) && (!want.top || within(top, want.top)) && (want.free || filled >= FILLED);
    before = wide;
    said.push(`${want.time} s: ${wide.toFixed(0)} m wide${want.wide ? ` (${want.wide.join(' to ')})` : ''}${fell ? ' SHRANK' : ''}, ${top.toFixed(0)} m high${want.top ? ` (${want.top.join(' to ')})` : ''}, filled ${filled.toFixed(2)}`);
  }
  report('cloud-head', ok, `${said.join(' | ')}${ok ? '' : `: the head may only widen (at most ${SHRINK * 100} % less than at the time before) and stay filled ${FILLED}: the trim in src/cloud/body.js eats what reaches past BODY in src/cloud/grid.js, so let BODY grow no slower than the flow spreads the cap`}`);
}

export async function cloud(page) {
  const at = (time) => page.evaluate(async (goal) => {
    const t = window.__meteor;
    t.pause();
    if (t.clock.stepped > goal) t.restart();
    await t.runTo(goal);
    const { slice, ...found } = await t.cloud.probe();
    let sum = 0;
    let mark = 2166136261;
    const bits = new Uint32Array(slice.buffer);
    for (let i = 0; i < slice.length; i++) {
      sum += slice[i];
      mark = Math.imul(mark ^ bits[i], 16777619) >>> 0;
    }
    return { ...found, sum, mark };
  }, time);

  await page.evaluate(() => window.__meteor.restart());
  const seen = {};
  for (const time of [22, 24, 25, 30, 40, 60, 120]) seen[time] = await at(time);
  const broken = [22, 30, 60].filter((time) => seen[time].bad);
  report('cloud-numbers', !broken.length, broken.length ? `cells that are not a number or infinite at ${broken.join(', ')} s: look for a division by zero in the cloud's passes` : 'every cell is a number at 22, 30 and 60 s');
  const spilled = [22, 25, 40, 60, 120].filter((time) => seen[time].outer > EMPTY);
  report('cloud-sides', !spilled.length, spilled.length ? `matter in the outer 3 cells at ${spilled.map((time) => `${time} s (${seen[time].outer})`).join(', ')}: keep the fade in the last pass of the cloud` : 'nothing touches a side or the top of the box');
  const reach = [22, 24, 30, 60].map((time) => `${time} s: ${seen[time].top.toFixed(0)} m high, ${seen[time].wide.toFixed(0)} m wide`);
  report('cloud-there', seen[24].sum > 0 && seen[60].top > 200, reach.join(' | '));

  await page.evaluate(() => window.__meteor.restart());
  const again = await at(24);
  report('cloud-same', again.mark === seen[24].mark && again.steps === seen[24].steps, `the matter at 24 s after a restart is bit for bit that of the first run (${again.steps} steps)`);

  await page.waitForTimeout(1000);
  const held = await at(24);
  report('cloud-pause', held.mark === again.mark && held.steps === again.steps, 'a pause changes nothing in the cloud');

  await head(page);
}
