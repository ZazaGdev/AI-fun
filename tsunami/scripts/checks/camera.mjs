import { VIEWS } from '../../src/camera/rise.js';
import { withPage } from '../chrome.mjs';
import { clean, report } from './report.mjs';

// The highest flood stands at 61 s, so after this no water comes near a viewpoint again.
const END = 130;
const FLOODED = 61;
const HELP = 'if not, look at LEAD and CLEARANCE in src/camera/rise.js';

async function untouched([names, end]) {
  const t = window.__tsunami;
  t.pause();
  t.restart();
  const seen = names.map((name) => {
    const camera = t.camera.clone();
    const flight = t.anotherFlight(camera, document.createElement('div'));
    flight.view(name);
    return { name, camera, flight, least: Infinity, leastAt: 0, left: null, from: camera.position.toArray(), sea: null };
  });
  const watch = (seconds) => {
    for (const one of seen) {
      one.flight.update(seconds);
      const { x, y, z } = one.camera.position;
      const over = y - (t.sim.waterAt(x, z)?.level ?? -Infinity);
      if (over < one.least) [one.least, one.leastAt] = [over, t.time];
      if (one.flight.mode !== 'watching') one.left ??= t.time;
      const there = t.sim.waterAt(one.from[0], one.from[2]);
      if (there && there.level > one.from[1]) one.sea ??= t.time;
    }
  };
  // In larger steps before and after the flood, because every look waits for the card.
  for (const [until, steps] of [[42, 20], [80, 6], [end, 20]]) await t.runTo(until, watch, steps);
  return seen.map(({ name, camera, flight, least, leastAt, left, sea }) => ({ name, least, leastAt, left, sea, mode: flight.mode, at: camera.position.toArray() }));
}

const look = (page) => page.evaluate(async () => {
  const t = window.__tsunami;
  // The canvas can be read only in the same turn in which the page has drawn it.
  await new Promise((done) => requestAnimationFrame(done));
  const { x, y, z } = t.camera.position;
  const small = document.createElement('canvas');
  Object.assign(small, { width: 96, height: 54 });
  const pen = small.getContext('2d');
  pen.drawImage(document.querySelector('canvas'), 0, 0, 96, 54);
  const grey = [];
  const { data } = pen.getImageData(0, 0, 96, 54);
  for (let k = 0; k < data.length; k += 4) grey.push((data[k] + data[k + 1] + data[k + 2]) / 3);
  const mean = grey.reduce((a, b) => a + b, 0) / grey.length;
  return { at: [x, y, z], mode: t.flight.mode, over: y - (t.sim.waterAt(x, z)?.level ?? -1000), spread: Math.sqrt(grey.reduce((a, v) => a + (v - mean) ** 2, 0) / grey.length), time: t.time };
});
const far = (a, b) => Math.hypot(...a.at.map((v, k) => v - b.at[k]));

export async function checkCamera() {
  const names = Object.keys(VIEWS);
  const problems = await withPage(async (page) => {
    for (const { name, least, leastAt, left, sea, mode } of await page.evaluate(untouched, [names, END])) {
      const never = sea === null ? 'the water never comes that high' : `the water stands over the viewpoint from ${sea.toFixed(1)} s on`;
      const words = left === null ? `it stayed, ${never}` : `it left at ${left.toFixed(1)} s, ${never}`;
      report(`untouched camera at ${name} stays dry`, least > 0.3 && (sea === null || left < sea) && mode !== 'rising', `${words}; at least ${least > 900 ? 'no water under it' : `${least.toFixed(2)} m over the water, at ${leastAt.toFixed(1)} s`} (0.3 m and more wanted; ${HELP})`);
    }

    await page.evaluate(async (at) => { const t = window.__tsunami; t.restart(); await t.runTo(at); }, FLOODED);
    const dry = [];
    for (const name of names) {
      await page.keyboard.press(`Digit${VIEWS[name].key}`);
      for (const pause of [60, 250, 500]) {
        await page.waitForTimeout(pause);
        dry.push({ name, ...(await look(page)) });
      }
    }
    const worst = dry.reduce((a, b) => (b.over < a.over ? b : a));
    const plain = dry.reduce((a, b) => (b.spread < a.spread ? b : a));
    report('a key for a flooded viewpoint shows no brown', worst.over > 0.3 && plain.spread > 12, `at ${worst.time.toFixed(0)} s, with keys 1 to 5: at least ${worst.over.toFixed(2)} m over the water (${worst.name}), the plainest picture spreads by ${plain.spread.toFixed(0)} of 255 (${plain.name}; 12 and more wanted, plain brown has about 5)`);

    await page.keyboard.press('Digit1');
    await page.waitForTimeout(900);
    const rising = await look(page);
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    const goingOn = await look(page);
    await page.mouse.move(900, 500);
    await page.mouse.down();
    await page.mouse.move(940, 505, { steps: 4 });
    await page.mouse.up();
    const taken = await look(page);
    await page.waitForTimeout(1500);
    const later = await look(page);
    report('pause does not stop a rise', rising.mode === 'rising' && goingOn.at[1] > rising.at[1] + 1, `${rising.at[1].toFixed(1)} m high, then ${goingOn.at[1].toFixed(1)} m`);
    report('a drag stops the rise', taken.mode === 'free' && later.mode === 'free' && far(taken, later) < 3, `it glides on for ${far(taken, later).toFixed(2)} m in 1.5 s and stays there`);

    await page.keyboard.press('Digit1');
    await page.waitForTimeout(900);
    const before = await look(page);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(1200);
    const kept = await look(page);
    report('a flight key stops the rise', before.mode === 'rising' && kept.mode === 'free' && far(before, kept) < 12, `mode ${kept.mode}, ${far(before, kept).toFixed(1)} m on from where the key was pressed`);

    await page.evaluate(() => { window.__tsunami.pause(); });
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(4500);
    const up = await look(page);
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(400);
    const again = await look(page);
    const [x, y, z] = VIEWS.street.from;
    report('restart goes back to the chosen viewpoint', up.mode === 'risen' && far(up, { at: VIEWS.above.from }) < 0.5 && again.mode === 'watching' && far(again, { at: [x, y, z] }) < 0.01, `risen to ${up.at.map((v) => v.toFixed(0)).join(', ')} while paused, after R at ${again.at.map((v) => v.toFixed(1)).join(', ')}`);
  }, { ready: () => window.__tsunami?.ready });
  clean('console while the camera moves', problems);
}
