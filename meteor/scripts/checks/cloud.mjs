import { report } from './report.mjs';

// A tenth of a thousandth: far below what the march draws.
const EMPTY = 0.0001;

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
}
