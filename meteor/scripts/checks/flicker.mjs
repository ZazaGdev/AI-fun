import { VIEWS } from '../../src/camera/views.js';
import { HIT_AT } from '../../src/event/script.js';
import { report } from './report.mjs';

const TIMES = [1, 5, 19].map((since) => HIT_AT + since);
const SEEN_FROM = ['terrace', 'roof', 'above'];
const PICTURES = 24;
const JUMP = 14;
const SHARE = 0.02;
const RESTING = 1;

// Run in the page. Every fourth point each way: a picture made smaller would average the flicker away.
const measure = async ([view, count, jump]) => {
  const t = window.__meteor;
  t.view(view);
  const canvas = document.querySelector('canvas');
  const small = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
  const context = small.getContext('2d', { willReadFrequently: true });
  // Through a data address: drawn straight from the canvas of the card, the picture comes out black.
  const read = async () => {
    const picture = new Image();
    picture.src = canvas.toDataURL('image/png');
    await picture.decode();
    context.drawImage(picture, 0, 0);
    const { data } = context.getImageData(0, 0, small.width, small.height);
    const points = [];
    for (let y = 0; y < small.height; y += 4) {
      for (let x = 0; x < small.width; x += 4) {
        const k = (y * small.width + x) * 4;
        points.push(data[k] * 0.3 + data[k + 1] * 0.59 + data[k + 2] * 0.11);
      }
    }
    return Float32Array.from(points);
  };
  const settle = async (pictures) => {
    for (let i = 0; i < pictures; i++) await t.byHand();
  };
  const apart = (a, b) => a.reduce((sum, v, k) => sum + Math.abs(v - b[k]), 0) / a.length;

  await settle(72);
  const first = await read();
  await new Promise((done) => setTimeout(done, 1000));
  await settle(3);
  const rest = apart(first, await read());

  const series = [first];
  for (let k = 1; k < count; k++) {
    await t.byHand(1);
    series.push(await read());
  }
  const { update } = t.cloud;
  const { update: smoke } = t.fall.trail;
  t.cloud.update = (time) => {
    update(time);
    t.cloud.air.shown.value = 0;
  };
  t.fall.trail.update = (time) => {
    smoke(time);
    t.fall.trail.smoking.value = 0;
  };
  await settle(2);
  const bare = await read();
  t.cloud.update = update;
  t.fall.trail.update = smoke;

  let cloud = 0;
  let flickering = 0;
  const last = series.at(-1);
  for (let p = 0; p < last.length; p++) {
    if (Math.abs(last[p] - bare[p]) < 6) continue;
    cloud++;
    for (let k = 1; k < series.length - 1; k++) {
      const up = series[k][p] - series[k - 1][p];
      const back = (after) => after !== undefined && Math.abs(up) > jump && (series[k][p] - after) * Math.sign(up) > jump;
      if (back(series[k + 1][p]) || back(series[k + 2]?.[p])) {
        flickering++;
        break;
      }
    }
  }
  return { share: flickering / Math.max(1, cloud), cloud: cloud / last.length, rest };
};

export async function flicker(page) {
  const found = [];
  // Without the flying stones: one that passes a point is meant to darken it for a picture or two.
  const showStones = (shown) => page.evaluate((on) => {
    window.__meteor.scene.traverse((one) => { if (one.geometry?.getAttribute?.('flyFrom')) one.visible = on; });
  }, shown);
  await showStones(false);
  await page.evaluate(() => window.__meteor.restart());
  for (const time of TIMES) {
    for (const view of SEEN_FROM) {
      await page.evaluate(async (goal) => {
        const t = window.__meteor;
        t.pause();
        if (t.clock.stepped > goal + 1e-6) t.restart();
        await t.runTo(goal);
      }, time);
      // Without its follow the camera stands: a picture that moves would count as flicker.
      const { from, to, fov } = VIEWS[view];
      found.push({ time, view, ...(await page.evaluate(measure, [{ from, to, fov }, PICTURES, JUMP])) });
    }
  }
  await showStones(true);
  const worst = found.filter((f) => f.share > SHARE || f.cloud === 0);
  const said = found.map((f) => `${f.time} s ${f.view} ${(f.share * 100).toFixed(2)} % of ${(f.cloud * 100).toFixed(0)} % covered`).join(', ');
  report('flicker', !worst.length, `${said} go up and down, of the points dust and smoke cover (at most ${SHARE * 100} %)${worst.length ? ': steady the march or the history in src/picture/air.js' : ''}`);
  const restless = found.filter((f) => f.rest >= RESTING);
  report('flicker-rest', !restless.length, `paused, two pictures a second apart differ by at most ${Math.max(...found.map((f) => f.rest)).toFixed(3)} of 255 (under ${RESTING})${restless.length ? ': something still changes while the time stands, look at the grain and the history' : ''}`);
}
