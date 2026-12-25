import { VIEWS } from '../src/camera/views.js';
import { PACES } from '../src/event/clock.js';
import { withPage } from './chrome.mjs';
import { clean, failed, report } from './checks/report.mjs';

const only = process.argv.slice(2).find((word) => word.startsWith('--only='))?.slice(7).split(',');
const WAIT = 600;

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

const CHECKS = { start, views, pause, pace, restart, move, bar };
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
