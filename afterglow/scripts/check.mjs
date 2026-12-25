import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cardLoad, requireCard, SIZE, withBrowser } from './chrome.mjs';
import { quickLoss, shortestWin } from './fights.mjs';
import { GAME } from './serve-frame.mjs';
import { sixteenTrails } from '../src/picture/scenes.js';
import { seen } from '../src/picture/shadow.js';

const MOST_BYTES = 2 * 1024 * 1024;
const MOST_PICTURE_MS = 12;
const MOST_RESTART_MS = 100;

const PARTS = ['page', 'frame', 'speed'];
const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));
const wrong = asked.find((word) => !PARTS.includes(word));
if (wrong) throw new Error(`There is no part "${wrong}". Name one or more of ${PARTS.join(', ')}, or none for all.`);
const wanted = (part) => !asked.length || asked.includes(part);

let failed = 0;
function expect(name, good, got = '') {
  console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${got === '' ? '' : `: ${got}`}`);
  if (!good) failed++;
}

const win = shortestWin();
const loss = quickLoss();

const stateOf = (frame) => frame.evaluate(() => window.__afterglow.state());

async function until(frame, test, seconds = 5) {
  const end = Date.now() + seconds * 1000;
  let state = await stateOf(frame);
  while (!test(state) && Date.now() < end) {
    await new Promise((done) => setTimeout(done, 100));
    state = await stateOf(frame);
  }
  return state;
}

async function playByHand(page, where, locked) {
  await page.waitForTimeout(1200);
  await page.mouse.move(SIZE.width * 0.15, SIZE.height * 0.2);
  await page.mouse.move(SIZE.width * 0.8, SIZE.height * 0.7, { steps: 12 });
  // Before anything is evaluated in the frame, because Chrome counts that as a press of the visitor.
  await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
  await page.waitForTimeout(600);
  const frame = page.frames()[where === 'frame' ? 1 : 0];
  let state = await stateOf(frame);
  expect(`${where}: a click begins, without a shot`, state.mode === 'playing' && state.shots === 0, `${state.mode}, ${state.shots} shots`);
  expect(`${where}: the fight begins looking at the first bullet, wherever the mouse was before`, Math.abs(state.player.yaw) < 0.05, state.player.yaw.toFixed(2));
  expect(`${where}: the sound begins with the click`, state.audio === 'running', state.audio);
  if (locked !== null) expect(`${where}: mouse lock ${locked ? 'taken' : 'not there'}`, state.locked === locked, state.locked);
  else console.log(`     ${where}: mouse lock ${state.locked ? 'taken' : 'refused'}`);

  await page.keyboard.down('w');
  await page.waitForTimeout(400);
  await page.keyboard.up('w');
  let next = await stateOf(frame);
  expect(`${where}: W moves`, state.player.z - next.player.z > 0.8, `${(state.player.z - next.player.z).toFixed(2)} m`);

  state = next;
  await page.mouse.move(SIZE.width / 2 + 120, SIZE.height / 2, { steps: 8 });
  await page.waitForTimeout(200);
  next = await stateOf(frame);
  expect(`${where}: the mouse turns`, next.player.yaw < state.player.yaw - 0.1, (next.player.yaw - state.player.yaw).toFixed(2));

  if (!next.locked) {
    await page.mouse.move(SIZE.width - 30, SIZE.height / 2);
    await page.waitForTimeout(150);
    state = await stateOf(frame);
    await page.waitForTimeout(500);
    next = await stateOf(frame);
    expect(`${where}: without a lock the view goes on turning at the edge`, next.player.yaw < state.player.yaw - 0.4, (next.player.yaw - state.player.yaw).toFixed(2));
    await page.mouse.move(SIZE.width / 2, SIZE.height / 2);
  }

  await page.mouse.down();
  await page.waitForTimeout(120);
  state = await stateOf(frame);
  expect(`${where}: the shot is heard, louder than the hum`, state.voices > 0 && state.heard.peak > 0.2, `${state.voices} voices, peak ${state.heard.peak.toFixed(2)}`);
  await page.waitForTimeout(400);
  await page.mouse.up();
  next = await stateOf(frame);
  expect(`${where}: a click fires once, also when held`, next.shots === 1, `${next.shots} shots`);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  state = await stateOf(frame);
  expect(`${where}: Esc pauses`, state.mode === 'paused', state.mode);
  expect(`${where}: silent when paused`, state.audio === 'suspended' && state.heard.now < 0.01, `${state.audio}, ${state.heard.now.toFixed(3)}`);
  await page.mouse.move(SIZE.width / 2 + 400, SIZE.height / 2, { steps: 8 });
  await page.waitForTimeout(1200);
  await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
  await page.waitForTimeout(400);
  next = await stateOf(frame);
  expect(`${where}: the view stands while paused`, Math.abs(next.player.yaw - state.player.yaw) < 0.05, (next.player.yaw - state.player.yaw).toFixed(2));
  expect(`${where}: a click goes on without a shot`, next.mode === 'playing' && next.shots === state.shots && next.audio === 'running', `${next.mode}, ${next.shots} shots, ${next.audio}`);

  await page.keyboard.press('r');
  next = await until(frame, (s) => s.restartMs !== null);
  expect(`${where}: R restarts within ${MOST_RESTART_MS} ms`, next.restartMs !== null && next.restartMs < MOST_RESTART_MS && next.shots === 0, `${next.restartMs?.toFixed(1)} ms`);

  const before = next.locked;
  await page.keyboard.press('Escape');
  // Chrome refuses the lock for a good second after Esc.
  await page.waitForTimeout(1700);
  await page.keyboard.press('r');
  await page.waitForTimeout(400);
  next = await stateOf(frame);
  expect(`${where}: R out of the pause plays with the mouse as before`, next.mode === 'playing' && next.locked === before, `${next.mode}, ${next.locked ? 'locked' : 'not locked'}`);

  await page.keyboard.press('m');
  await page.waitForTimeout(500);
  state = await stateOf(frame);
  await page.keyboard.press('m');
  await page.waitForTimeout(500);
  next = await stateOf(frame);
  expect(`${where}: M turns the sound off and on`, state.audio === 'suspended' && next.audio === 'running', `${state.audio}, ${next.audio}`);

  await frame.evaluate(() => window.__afterglow.hold(true));
  await page.waitForTimeout(1700);
  state = await stateOf(frame);
  await frame.evaluate(() => window.__afterglow.hold(false));
  await page.waitForTimeout(400);
  next = await stateOf(frame);
  expect(`${where}: silent when the pictures stop`, state.audio === 'suspended' && next.audio === 'running', `${state.audio}, then ${next.audio}`);

  await frame.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(400);
  state = await stateOf(frame);
  await frame.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(`${where}: silent and paused when hidden`, state.audio === 'suspended' && state.mode === 'paused', `${state.audio}, ${state.mode}`);
  return frame;
}

async function fightAndReplay(page, frame) {
  await frame.evaluate((inputs) => window.__afterglow.play(inputs), loss.inputs);
  let state = await until(frame, (s) => s.mode === 'dead', loss.real + 10);
  expect('a hit ends the try', state.mode === 'dead', state.mode);
  await frame.evaluate(() => window.__afterglow.stopFeeding());
  await page.waitForTimeout(500);
  await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
  state = await until(frame, (s) => s.restartMs !== null);
  expect('a click begins a new try at once, without a shot', state.mode === 'playing' && state.shots === 0 && state.restartMs < MOST_RESTART_MS, `${state.mode}, ${state.restartMs?.toFixed(1)} ms`);

  await frame.evaluate((inputs) => window.__afterglow.play(inputs), win.inputs);
  state = await until(frame, (s) => s.mode === 'replay', win.real + 20);
  expect('the made-up player wins on the page and the replay begins by itself', state.mode === 'replay', state.mode);
  const from = Date.now();
  await frame.evaluate(() => window.__afterglow.stopFeeding());
  const length = state.time;
  state = await until(frame, (s) => s.mode === 'after', length * 3 + 10);
  const lasted = (Date.now() - from) / 1000;
  const world = state.time;
  expect('the replay comes to its end', state.mode === 'after', state.mode);
  expect('it lasts as long as the world time of the fight, within 5 %', Math.abs(lasted / world - 1) < 0.05, `${lasted.toFixed(2)} s for ${world.toFixed(2)} s of world time`);
  const [first, again] = await frame.evaluate(() => [window.__afterglow.events('first'), window.__afterglow.events('replay')]);
  expect('the replay has the same events as the fight', first === again && first.length > 1000, `${JSON.parse(first).length} and ${JSON.parse(again ?? '[]').length} events`);
  console.log(`     fight: ${state.score.real.toFixed(2)} s for the player, ${state.score.light.toFixed(2)} s of light; replay ${lasted.toFixed(2)} s`);
}

async function lightAndSpeed(page) {
  const lamps = [[-4.2, 1.2, 0], [3.6, 1.5, -4.4], [-1.6, 1.0, -0.8], [6.8, 2.0, 2.4]];
  const points = [];
  // The middle of a picture point of the probe, so that what is read is what is compared.
  const centre = (at) => (Math.floor(((at + 9) / 18) * 512) + 0.5) * (18 / 512) - 9;
  for (let x = -7.6; x <= 7.6; x += 0.4) for (let z = -5.6; z <= 5.6; z += 0.4) points.push([centre(x), centre(z)]);
  let dark = 0;
  let lit = 0;
  const through = [];
  const blocked = [];
  for (const lamp of lamps) {
    const got = await page.evaluate(([l, p]) => window.__afterglow.probe(l, p), [lamp, points]);
    points.forEach(([x, z], i) => {
      const share = seen([x, 0.012, z], lamp);
      // Under a box the floor cannot be seen from above.
      if (seen([x, 0.012, z], [x, 3.9, z]) < 1) return;
      if (share === 0) {
        dark++;
        if (got[i] > 1) through.push(`lamp ${lamp} at ${x.toFixed(1)}, ${z.toFixed(1)} reads ${got[i]}`);
      } else if (share === 1) {
        lit++;
        if (got[i] <= 1) blocked.push(`lamp ${lamp} at ${x.toFixed(1)}, ${z.toFixed(1)} reads ${got[i]}`);
      }
    });
  }
  expect('the shader lets no light through a box', dark > 200 && through.length === 0, `${dark} points in shadow, ${through.length} lit${through.length ? ` (${through[0]}): see src/picture/shadow.js` : ''}`);
  expect('and lights what has a free way', lit > 1000 && blocked.length / lit < 0.01, `${lit} points in the open, ${blocked.length} dark`);

  const load = cardLoad();
  console.log(`     card: ${await requireCard(page)}; before the timing: ${load}`);
  const { times, lines } = await page.evaluate(([scene]) => window.__afterglow.bench(scene, 240), [sixteenTrails()]);
  times.sort((a, b) => a - b);
  const at = (share) => times[Math.min(times.length - 1, Math.floor(times.length * share))];
  expect(`1920 x 1080 with ${lines} trails lit: under ${MOST_PICTURE_MS} ms at the 99th percentile`, lines === 16 && at(0.99) < MOST_PICTURE_MS, `median ${at(0.5).toFixed(2)} ms, 99th ${at(0.99).toFixed(2)} ms over ${times.length} pictures`);
}

await withBrowser(async ({ open, problems, strangers }) => {
  const bytes = (await stat(fileURLToPath(new URL('../dist/index.html', import.meta.url)))).size;
  expect('the build is under 2 MB', bytes < MOST_BYTES, `${(bytes / 1024).toFixed(0)} KB in one file`);

  if (wanted('page')) {
    const page = await open(`${GAME}#check`);
    const frame = await playByHand(page, 'page', null);
    await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
    await fightAndReplay(page, frame);
    await page.context().close();
  }

  if (wanted('frame')) {
    let page = await open('/?check');
    await playByHand(page, 'frame', false);
    const origin = await page.frames()[1].evaluate(() => window.origin);
    expect('the frame is locked (no origin of its own)', origin === 'null', origin);
    await page.context().close();

    page = await open('/?check&lock');
    await page.waitForTimeout(1200);
    await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
    await page.waitForTimeout(600);
    const state = await stateOf(page.frames()[1]);
    console.log(`     frame with allow-pointer-lock: mouse lock ${state.locked ? 'taken' : 'refused by this headless browser'}`);
    await page.context().close();
  }

  if (wanted('speed')) {
    const page = await open(`${GAME}#check`);
    await page.waitForTimeout(900);
    await lightAndSpeed(page);
    await page.context().close();
  }

  expect('no request to another address', strangers.length === 0, strangers.slice(0, 3).join(', '));
  expect('nothing in the console', problems.length === 0, [...new Set(problems)].slice(0, 4).join(' | '));
});

console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
