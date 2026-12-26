import { boxAt, sinceAt } from '../../src/cloud/grid.js';
import { headShape } from '../../src/cloud/shape.js';
import { HIT_AT, HIT_POINT } from '../../src/event/script.js';
import { report } from './report.mjs';

// A tenth of a thousandth: far below what the march draws.
const EMPTY = 0.0001;

// The bounds must shut out two clouds that went wrong: one torn (629 and 702 m 60 and 100 s after the hit, filled 0.59 and 0.20) and one trimmed to a fist of 280 m.
// Seconds after the hit.
const HEAD = [
  { since: 15 }, { since: 19, wide: [320, 420] }, { since: 24 }, { since: 27 },
  { since: 30, wide: [400, 520], top: [350, 430] }, { since: 33 }, { since: 36 }, { since: 39 }, { since: 49 },
  { since: 60, wide: [420, 540], top: [470, 580] },
  { since: 100, wide: [0, 660], free: true },
];
// The probe sees every fourth cell, so one sample more or less at the rim is already some 4 %.
const SHRINK = 0.04;
const FILLED = 0.85;
const SEAM = 0.02;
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
    }, HIT_AT + want.since);
    const { cell, origin } = boxAt(sinceAt(steps));
    const { wide, top, filled } = headShape({ slice, cell, origin, ground: HIT_POINT[1] });
    const fell = !want.free && wide < before * (1 - SHRINK);
    ok &&= !fell && (!want.wide || within(wide, want.wide)) && (!want.top || within(top, want.top)) && (want.free || filled >= FILLED);
    before = wide;
    said.push(`${want.since} s: ${wide.toFixed(0)} m wide${want.wide ? ` (${want.wide.join(' to ')})` : ''}${fell ? ' SHRANK' : ''}, ${top.toFixed(0)} m high${want.top ? ` (${want.top.join(' to ')})` : ''}, filled ${filled.toFixed(2)}`);
  }
  report('cloud-head', ok, `after the hit, ${said.join(' | ')}${ok ? '' : `: the head may only widen (at most ${SHRINK * 100} % less than at the time before) and stay filled ${FILLED}: the trim in src/cloud/body.js eats what reaches past BODY in src/cloud/grid.js, so let BODY grow no slower than the flow spreads the cap`}`);
}

// The trail is marched in two places, outside and inside the box of the cloud. The same picture with the cloud switched
// off, so that the trail is all marched outside, must show the same smoke wherever no dust lies over it.
export async function smokeSeam(page) {
  const { share, smoke } = await page.evaluate(async (at) => {
    const t = window.__meteor;
    const { update } = t.cloud;
    const smoky = t.fall.trail.update;
    t.pause();
    if (t.clock.stepped > at) t.restart();
    await t.runTo(at);
    const canvas = document.querySelector('canvas');
    const flat = document.createElement('canvas');
    Object.assign(flat, { width: canvas.width, height: canvas.height });
    const pen = flat.getContext('2d', { willReadFrequently: true });
    const picture = async (split, smoking) => {
      t.cloud.update = (time) => {
        update(time);
        if (split) return;
        t.cloud.air.shown.value = 0;
        t.fall.trail.boxed.value = 0;
      };
      t.fall.trail.update = (time) => {
        smoky(time);
        if (!smoking) t.fall.trail.smoking.value = 0;
      };
      // Another view first, because the layer keeps its history as long as time and camera stand.
      t.view('street');
      await t.byHand();
      t.view('above');
      for (let i = 0; i < 40; i++) await t.byHand();
      // Through toDataURL, because drawn straight from a WebGPU canvas the picture reads black.
      const still = new Image();
      still.src = canvas.toDataURL('image/png');
      await still.decode();
      pen.drawImage(still, 0, 0);
      return pen.getImageData(0, 0, flat.width, flat.height).data;
    };
    const [both, bare, apart, empty] = [await picture(true, true), await picture(true, false), await picture(false, true), await picture(false, false)];
    Object.assign(t.cloud, { update });
    t.fall.trail.update = smoky;
    t.view('terrace');
    await t.byHand();
    const gap = (a, b, k) => Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]));
    let [smoke, off] = [0, 0];
    for (let k = 0; k < both.length; k += 4) {
      if (gap(apart, empty, k) < 25 || gap(bare, empty, k) > 2) continue;
      smoke++;
      if (gap(both, apart, k) > 8) off++;
    }
    return { share: off / Math.max(1, smoke), smoke };
  }, HIT_AT + 33);
  report('smoke-seam', smoke > 5000 && share < SEAM, `${(share * 100).toFixed(1)} % of ${smoke} pixels of bare smoke differ between the two marches (under ${SEAM * 100} %)${share < SEAM ? '' : ': light and density of the trail must come from smokeLight and trailAt in src/fall/trail.js both there and in src/cloud/march.js'}`);
}

export async function cloud(page) {
  const at = (since) => page.evaluate(async (goal) => {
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
  }, HIT_AT + since);

  await page.evaluate(() => window.__meteor.restart());
  const seen = {};
  for (const since of [1, 3, 4, 9, 19, 39, 99]) seen[since] = await at(since);
  const broken = [1, 9, 39].filter((since) => seen[since].bad);
  report('cloud-numbers', !broken.length, broken.length ? `cells that are not a number or infinite ${broken.join(', ')} s after the hit: look for a division by zero in the cloud's passes` : 'every cell is a number 1, 9 and 39 s after the hit');
  const spilled = [1, 4, 19, 39, 99].filter((since) => seen[since].outer > EMPTY);
  report('cloud-sides', !spilled.length, spilled.length ? `matter in the outer 3 cells ${spilled.map((since) => `${since} s (${seen[since].outer})`).join(', ')} after the hit: keep the fade in the last pass of the cloud` : 'nothing touches a side or the top of the box');
  const reach = [1, 3, 9, 39].map((since) => `${since} s: ${seen[since].top.toFixed(0)} m high, ${seen[since].wide.toFixed(0)} m wide`);
  report('cloud-there', seen[3].sum > 0 && seen[39].top > 200, `after the hit, ${reach.join(' | ')}`);

  await page.evaluate(() => window.__meteor.restart());
  const again = await at(3);
  report('cloud-same', again.mark === seen[3].mark && again.steps === seen[3].steps, `the matter 3 s after the hit, run after a restart, is bit for bit that of the first run (${again.steps} steps)`);

  await page.waitForTimeout(1000);
  const held = await at(3);
  report('cloud-pause', held.mark === again.mark && held.steps === again.steps, 'a pause changes nothing in the cloud');

  await head(page);
  await smokeSeam(page);
}
