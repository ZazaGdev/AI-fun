import { VIEWS } from '../../src/camera/views.js';
import { HIT_AT } from '../../src/event/script.js';
import { report } from './report.mjs';

// The owner's faults of 2026-12-26, each with what it measured while it was there.
const SCALES = { allowed: 0.12, broken: 0.26 };
const SPIKE = { allowed: 20, broken: 43 };
const JERK = { allowed: 0.12, broken: 0.75 };
const COMB = { allowed: 1.1, broken: 2.54 };

const ROUGH = 2.5;
const SMOKE = { from: [235, 60, 40], to: [120, 20, -60], fov: 58 };

const helpers = () => {
  const canvas = document.querySelector('canvas');
  window.__light = async () => {
    const shot = new Image();
    shot.src = canvas.toDataURL('image/png');
    await shot.decode();
    const made = Object.assign(document.createElement('canvas'), { width: shot.width, height: shot.height });
    const context = made.getContext('2d', { willReadFrequently: true });
    context.drawImage(shot, 0, 0);
    const { data } = context.getImageData(0, 0, shot.width, shot.height);
    return { wide: shot.width, high: shot.height, light: Float32Array.from({ length: shot.width * shot.height }, (_, k) => data[k * 4] * 0.3 + data[k * 4 + 1] * 0.59 + data[k * 4 + 2] * 0.11) };
  };
  // Means of squares of points, so that the film grain does not hide what is looked for.
  window.__blocks = ({ wide, high, light }, size) => {
    const [w, h] = [Math.floor(wide / size), Math.floor(high / size)];
    const out = new Float32Array(w * h);
    for (let y = 0; y < h * size; y++) for (let x = 0; x < w * size; x++) out[Math.floor(y / size) * w + Math.floor(x / size)] += light[y * wide + x] / (size * size);
    return { wide: w, high: h, light: out };
  };
  window.__goTo = async (time) => {
    const t = window.__meteor;
    t.pause();
    if (t.clock.stepped > time + 1e-6) t.restart();
    await t.runTo(time);
  };
};

const lookAtHead = async ([time, from]) => {
  const t = window.__meteor;
  await window.__goTo(time);
  const head = t.sky.head.at.value.toArray();
  const way = head.map((v, k) => v - from[k]);
  const long = Math.hypot(...way);
  t.view({ from, to: from.map((v, k) => v + (way[k] / long) * 100 + [0, 14, -18][k]), fov: 58 });
  const { render } = t.picture;
  const without = async (part) => {
    t.picture.render = (...all) => {
      if (part) part.value = 0;
      render(...all);
    };
    for (let i = 0; i < 60; i++) await t.byHand();
    t.picture.render = render;
    return window.__blocks(await window.__light(), 6);
  };
  const [full, headless, clear] = [await without(null), await without(t.fall.headPower), await without(t.fall.trail.smoking)];
  const { wide, high } = full;
  const seen = t.camera.position.clone().set(...head).project(t.camera);
  const [cx, cy] = [(seen.x * 0.5 + 0.5) * wide, (0.5 - seen.y * 0.5) * high];
  const unit = high / 58;
  let rough = 0;
  let many = 0;
  let spike = 0;
  for (let y = 3; y < high * 0.62; y++) {
    for (let x = 3; x < wide - 3; x++) {
      const away = Math.hypot(x - cx, y - cy) / unit;
      const k = y * wide + x;
      if (away < 12) spike = Math.max(spike, clear.light[k] - full.light[k]);
      if (away < 12 || away > 45) continue;
      const own = (i) => full.light[i] - headless.light[i];
      rough += Math.abs(own(k) - (own(k - 3) + own(k + 3) + own(k - 3 * wide) + own(k + 3 * wide)) / 4);
      many++;
    }
  }
  return { rough: rough / many, spike };
};

async function sky(page) {
  const found = await page.evaluate(lookAtHead, [HIT_AT - 1, VIEWS.terrace.from]);
  report('sky-smooth', found.rough <= SCALES.allowed, `the light of the head is ${found.rough.toFixed(2)} of 255 rough in the sky round it a second before the hit (${SCALES.allowed} allowed, ${SCALES.broken} when scales lay over the sky)${found.rough <= SCALES.allowed ? '' : ': tear only the core of the head, in src/fall/head.js'}`);
  report('trail-lit', found.spike <= SPIKE.allowed, `the trail near the head is at most ${found.spike.toFixed(0)} of 255 darker than the sky without it (${SPIKE.allowed} allowed, ${SPIKE.broken} when it was a dark spike)${found.spike <= SPIKE.allowed ? '' : ': lay the glow of src/picture/sky.js before the smoke, in src/fall/trail.js'}`);
}

const watchSmoke = async ([time, view, ROUGH]) => {
  const t = window.__meteor;
  await window.__goTo(time);
  t.view(view);
  for (let i = 0; i < 24; i++) await t.byHand(1);
  let shot = await window.__light();
  let last = window.__blocks(shot, 6);
  let { steps } = t.cloud.sim;
  const moved = { stepping: [], between: [] };
  for (let k = 0; k < 16; k++) {
    await t.byHand(1);
    shot = await window.__light();
    const now = window.__blocks(shot, 6);
    const apart = now.light.reduce((sum, v, i) => sum + Math.abs(v - last.light[i]), 0) / now.light.length;
    (t.cloud.sim.steps > steps ? moved.stepping : moved.between).push(apart);
    ({ steps } = t.cloud.sim);
    last = now;
  }
  // The same moment once it has come to rest: the grain is the same, so only what the movement leaves behind differs.
  for (let i = 0; i < 64; i++) await t.byHand();
  const rest = await window.__light();
  const { render } = t.picture;
  t.picture.render = (...all) => {
    t.cloud.air.shown.value = 0;
    // Both, or the picture lays the layer it holds while paused over this one too and no point counts as smoke.
    t.fall.trail.smoking.value = 0;
    render(...all);
  };
  for (let i = 0; i < 3; i++) await t.byHand();
  const bare = await window.__light();
  t.picture.render = render;
  const { wide, high } = rest;
  let comb = 0;
  let many = 0;
  const own = (k) => shot.light[k] - rest.light[k];
  for (let y = 6; y < high - 6; y += 2) {
    for (let x = 6; x < wide - 6; x += 2) {
      const k = y * wide + x;
      if (Math.abs(rest.light[k] - bare.light[k]) < 12) continue;
      if (Math.abs(own(k) - (own(k - 4) + own(k + 4) + own(k - 4 * wide) + own(k + 4 * wide)) / 4) > ROUGH) comb++;
      many++;
    }
  }
  if (many < 5000) throw new Error(`Only ${many} points of smoke were found at ${time} s, so the comb check would pass blind: look at how it takes the picture without smoke.`);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  return { jerk: mean(moved.stepping) / mean(moved.between) - 1, comb: (comb / many) * 100 };
};

async function smoke(page) {
  const found = [];
  for (const time of [HIT_AT + 25, HIT_AT + 37]) found.push({ time, ...(await page.evaluate(watchSmoke, [time, SMOKE, ROUGH])) });
  const jerk = Math.max(...found.map((f) => f.jerk));
  const comb = Math.max(...found.map((f) => f.comb));
  const said = (what, digits) => found.map((f) => `${f[what].toFixed(digits)} at ${f.time} s`).join(', ');
  report('smoke-even', jerk <= JERK.allowed, `a picture in which the fluid takes a step changes more than the others by a share of ${said('jerk', 2)} (${JERK.allowed} allowed, ${JERK.broken} when the smoke trembled)${jerk <= JERK.allowed ? '' : ': something in src/cloud/ is shown as of the last step and not as of the time of the picture'}`);
  report('smoke-uncombed', comb <= COMB.allowed, `of the points of moving smoke ${said('comb', 2)} percent stand out by over ${ROUGH} of 255 against the same smoke at rest (${COMB.allowed} allowed, ${COMB.broken} when its edges were combed)${comb <= COMB.allowed ? '' : ': the jitter of the march is left over, look at resolve() in src/picture/air.js'}`);
}

export async function steady(page) {
  await page.evaluate(helpers);
  await sky(page);
  await smoke(page);
}
