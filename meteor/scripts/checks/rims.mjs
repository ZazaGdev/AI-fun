import { HIT_AT } from '../../src/event/script.js';
import { report } from './report.mjs';

const SINCE = 7;
const VIEW = { from: [300, 52, 70], to: [40, 0, 150], fov: 58 };
const STEP = 16;
const RIM = { allowed: 1.4, broken: { moving: 1.99, paused: 1.84 } };

// Run in the page. Most stones are darker than the dust behind them, so brighter points are rims and smears, and the few stones
// before the darkest cloud: 1.1 moving and 0.9 paused without any rim.
const measure = async ([goal, view, step]) => {
  const t = window.__meteor;
  const canvas = document.querySelector('canvas');
  const small = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
  const context = small.getContext('2d', { willReadFrequently: true });
  const read = async () => {
    const picture = new Image();
    picture.src = canvas.toDataURL('image/png');
    await picture.decode();
    context.drawImage(picture, 0, 0);
    const { data } = context.getImageData(0, 0, small.width, small.height);
    return Float32Array.from({ length: data.length / 4 }, (_, k) => data[k * 4] * 0.3 + data[k * 4 + 1] * 0.59 + data[k * 4 + 2] * 0.11);
  };
  t.pause();
  if (t.clock.stepped > goal - 0.5) t.restart();
  await t.runTo(goal - 0.5);
  t.view(view);
  for (let i = 0; i < 30; i++) await t.byHand(1);
  const moving = await read();
  for (let i = 0; i < 70; i++) await t.byHand();
  const paused = await read();
  const stones = [];
  t.scene.traverse((one) => { if (one.geometry?.getAttribute?.('flyFrom')) stones.push(one); });
  for (const one of stones) one.visible = false;
  // Looked away from and back, because a paused picture is held and would go on showing them.
  t.view({ ...view, to: [140, 0, 50] });
  await t.byHand();
  t.view(view);
  for (let i = 0; i < 70; i++) await t.byHand();
  const bare = await read();
  for (const one of stones) one.visible = true;
  const shareOf = (seen) => {
    let [brighter, darker] = [0, 0];
    seen.forEach((v, k) => {
      if (v - bare[k] > step) brighter++;
      if (bare[k] - v > step) darker++;
    });
    return { share: brighter / Math.max(1, darker), darker };
  };
  return { moving: shareOf(moving), paused: shareOf(paused) };
};

export async function rims(page) {
  const found = await page.evaluate(measure, [HIT_AT + SINCE, VIEW, STEP]);
  for (const [name, { share, darker }] of Object.entries(found)) {
    const good = share <= RIM.allowed && darker > 100;
    report(`rims-${name}`, good, `${SINCE} s after the hit, ${name}, ${share.toFixed(2)} points are brighter with the flying stones than without for each that is darker (${RIM.allowed} allowed, ${RIM.broken[name]} when stones had bright rims; ${darker} darker)${good ? '' : ': dust is laid over an edge by the wrong distance, look at src/picture/edge.js and the kept depth in resolve() of src/picture/air.js'}`);
  }
}
