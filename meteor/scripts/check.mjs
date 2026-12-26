import { VIEWS } from '../src/camera/views.js';
import { PACES } from '../src/event/clock.js';
import { HIT_AT } from '../src/event/script.js';
import { withPage } from './chrome.mjs';
import { cloud } from './checks/cloud.mjs';
import { falling } from './checks/falling.mjs';
import { flicker } from './checks/flicker.mjs';
import { clean, failed, limit, report } from './checks/report.mjs';
import { rims } from './checks/rims.mjs';
import { steady } from './checks/steady.mjs';
import { strike } from './checks/strike.mjs';
import { wave } from './checks/wave.mjs';

const only = process.argv.slice(2).find((word) => word.startsWith('--only='))?.slice(7).split(',');
const WAIT = 600;
const BEFORE = HIT_AT - 2;

const read = (page) => page.evaluate(() => {
  const t = window.__meteor;
  return { time: t.clock.time, pace: t.clock.pace, paused: t.clock.paused, at: t.camera.position.toArray(), turn: t.camera.quaternion.toArray(), bar: document.getElementById('bar').hidden, loaded: t.loaded };
});
const apart = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));
const press = async (page, key) => {
  await page.keyboard.press(key);
  await page.waitForTimeout(WAIT);
  return read(page);
};
const hold = async (page, key) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(WAIT);
  await page.keyboard.up(key);
  await page.waitForTimeout(WAIT);
  return read(page);
};

async function start(page) {
  const { loaded } = await read(page);
  report('start', loaded < 15000, `ready after ${(loaded / 1000).toFixed(1)} s (under 15 s)`);
}

// Before all others, because the strike is only seen for the first time once in the life of a page.
async function firstHit(page) {
  const now = await page.evaluate(async (hit) => {
    const t = window.__meteor;
    await t.runTo(hit - 1);
    t.play();
    return new Promise((done) => {
      let most = 0;
      let last = null;
      const step = (at) => {
        if (last !== null && t.time > hit - 0.5) most = Math.max(most, at - last);
        last = at;
        if (t.time < hit + 2) requestAnimationFrame(step);
        else done(most);
      };
      requestAnimationFrame(step);
    });
  }, HIT_AT);
  await page.evaluate(() => { window.__meteor.restart(); window.__meteor.play(); });
  limit('first-hit', { now, allowed: 120, broken: 273, unit: 'ms' }, 'is the longest a picture stands from 0.5 s before the hit to 2 s after it when the strike is seen for the first time; draw every new pass once while loading, in src/main.js');
}

async function views(page) {
  const wrong = [];
  for (const { key, from } of [...Object.values(VIEWS)].reverse()) {
    const { at } = await press(page, `Digit${key}`);
    if (apart(at, from) > 0.1) wrong.push(`${key} went to ${at.map((v) => v.toFixed(1))} and not ${from}`);
  }
  report('views', !wrong.length, wrong.join(' | ') || 'the keys 1 to 5 each go to their viewpoint');
}

async function pause(page) {
  await press(page, 'Digit1');
  const stopped = await press(page, 'Space');
  const moved = await hold(page, 'KeyW');
  const going = await press(page, 'Space');
  report('pause', stopped.paused && moved.time === stopped.time, `Space holds the time at ${stopped.time.toFixed(2)} s (${moved.time.toFixed(2)} s later)`);
  report('pause-camera', apart(moved.at, stopped.at) > 1, `the camera moved ${apart(moved.at, stopped.at).toFixed(1)} m while the time stood`);
  report('play', !going.paused && going.time > moved.time, `Space again lets the time go on, to ${going.time.toFixed(2)} s`);
}

async function pace(page) {
  const seen = [];
  for (let k = 0; k < PACES.length; k++) seen.push((await press(page, 'KeyT')).pace);
  const wanted = [...PACES.slice(1), PACES[0]];
  report('pace', seen.every((v, k) => v === wanted[k]), `T goes through ${seen.join(', ')} (${wanted.join(', ')} wanted)`);
}

async function restart(page) {
  await page.waitForTimeout(1500);
  const before = await press(page, 'Space');
  const after = await press(page, 'KeyR');
  await press(page, 'Space');
  report('restart', before.time > 1 && after.time === 0, `R goes from ${before.time.toFixed(2)} s back to ${after.time.toFixed(2)} s`);
}

async function move(page) {
  const from = await press(page, 'Digit1');
  const walked = await hold(page, 'KeyW');
  report('walk', apart(walked.at, from.at) > 1, `W moved the camera ${apart(walked.at, from.at).toFixed(1)} m`);
  const { width, height } = page.viewportSize();
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down();
  await page.mouse.move(width / 2 + 220, height / 2 + 40, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(WAIT);
  const turned = await read(page);
  report('drag', apart(turned.turn, walked.turn) > 0.05, `a drag turned the camera by ${apart(turned.turn, walked.turn).toFixed(2)}`);
}

async function bar(page) {
  const hidden = await press(page, 'KeyH');
  const back = await press(page, 'KeyH');
  report('bar', hidden.bar && !back.bar, `H hides the bar and shows it again (${hidden.bar}, ${back.bar})`);
}

// Run in the page: the state of everything that moves, and the picture made small so that grain averages out.
const helpers = () => {
  // A bare ArrayBuffer turns into {} in JSON, so that two of them always compare as the same.
  window.__state = async () => JSON.stringify(await window.__meteor.buffers(), (key, v) => {
    if (v instanceof ArrayBuffer) return Array.from(new Float32Array(v));
    return ArrayBuffer.isView(v) ? Array.from(v) : v;
  });
  window.__small = async () => {
    for (let i = 0; i < 24; i++) await window.__meteor.byHand();
    const small = Object.assign(document.createElement('canvas'), { width: 160, height: 90 });
    const context = small.getContext('2d', { willReadFrequently: true });
    // Through a data address: drawn straight from the canvas of the card, the picture comes out black.
    const picture = new Image();
    picture.src = document.querySelector('canvas').toDataURL('image/png');
    await picture.decode();
    context.drawImage(picture, 0, 0, 160, 90);
    const { data } = context.getImageData(0, 0, 160, 90);
    if (!data.some((v, k) => k % 4 < 3 && v > 0)) throw new Error('The picture read back is black all over: read it from canvas.toDataURL in the same task as the last byHand.');
    return Array.from(data);
  };
  window.__to = async (time) => {
    const t = window.__meteor;
    t.pause();
    if (t.clock.stepped > time) t.restart();
    await t.runTo(time);
  };
};
const unlike = (a, b) => a.reduce((sum, v, k) => sum + Math.abs(v - b[k]), 0) / a.length;

async function still(page) {
  await press(page, 'Digit1');
  await page.evaluate(helpers);
  await page.evaluate((time) => window.__to(time), BEFORE);
  const before = await page.evaluate(() => window.__state());
  await hold(page, 'KeyA');
  await page.waitForTimeout(3000 - 2 * WAIT);
  const after = await page.evaluate(() => window.__state());
  report('pause-buffers', before === after, `3 s of pause at ${BEFORE} s with the camera moving ${before === after ? 'changes nothing' : 'changes the buffers: something moves by the wall clock'}`);
}

async function again(page) {
  await page.evaluate(helpers);
  const run = () => page.evaluate(async (time) => {
    const t = window.__meteor;
    t.view('terrace');
    await window.__to(time);
    await t.byHand();
    return { state: await window.__state(), picture: await window.__small() };
  }, BEFORE);
  const first = await run();
  await page.evaluate(() => window.__meteor.restart());
  const second = await run();
  report('restart-same', first.state === second.state, `the run after a restart has bit for bit the buffers of the first at ${BEFORE} s`);
  await page.evaluate((time) => window.__to(time), HIT_AT + 3);
  await page.evaluate((time) => window.__to(time), HIT_AT - 4);
  const third = await run();
  const far = unlike(first.picture, third.picture);
  report('run-to', first.state === third.state && far < 1.5, `runTo from ${HIT_AT - 4} s gives the picture of ${BEFORE} s again (${far.toFixed(2)} of 255 apart, under 1.5)`);
}

async function slow(page) {
  await page.evaluate(helpers);
  const run = (pace) => page.evaluate(async ([by, goal]) => {
    const t = window.__meteor;
    t.view('terrace');
    t.restart();
    await t.byHand();
    t.clock.play();
    t.pace(by);
    while (t.clock.time < goal - 1e-6) t.clock.tick(1 / 60);
    t.pause();
    t.pace(1);
    await t.byHand();
    return { time: t.clock.time, state: await window.__state() };
    // Before the slowing of the last second, inside which the pictures of two paces do not land on the same time.
  }, [pace, HIT_AT - 1.5]);
  const [full, sixteenth] = [await run(1), await run(1 / 16)];
  // To a millionth, because a time counted in sixteenths ends a rounding error apart.
  const round = (state) => state.replace(/-?\d+\.\d+(e-?\d+)?/g, (v) => Number(v).toPrecision(6));
  report('pace-same', round(full.state) === round(sixteenth.state), `to ${sixteenth.time.toFixed(4)} s at pace 1/16 gives what pace 1 gives at ${full.time.toFixed(4)} s`);
}

const CHECKS = { start, firstHit, views, pause, pace, restart, move, bar, still, again, slow, falling, cloud, flicker, rims, steady, wave, strike };
const chosen = Object.keys(CHECKS).filter((name) => !only || only.includes(name));
if (only && chosen.length !== only.length) {
  console.error(`There is no check called ${only.filter((name) => !CHECKS[name])}: use ${Object.keys(CHECKS).join(', ')}.`);
  process.exit(2);
}

try {
  const problems = await withPage(async (page) => {
    for (const name of chosen) await CHECKS[name](page);
  }, { size: { width: 1280, height: 720 }, ready: () => window.__meteor?.ready });
  clean('console', [...new Set(problems)]);
  if (failed.length) process.exitCode = 1;
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
