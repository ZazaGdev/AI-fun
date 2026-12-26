import { statSync } from 'node:fs';
import { delayOf } from '../../src/sound/blasts.js';
import { ROOT } from '../chrome.mjs';
import { FIRST, SEED, click, newBoard, state, truthOf } from './shared.mjs';

const RATE = 48000;
const MOST_PEAK = 0.708;
const LATE_MOST = 0.02;
const QUIET_AFTER = 0.05;
const ENDED_WITHIN = 200;
const SEE = 'see src/sound/sound.js, cues.js and mixer.js';

const report = (page) => page.evaluate(() => window.__minefield.sound());
const loudness = (page, milliseconds) => page.evaluate((ms) => window.__minefield.loudness(ms), milliseconds);
const until = (page, test, argument) => page.waitForFunction(test, argument, { timeout: 8000 }).then(() => true, () => false);
const running = (page) => until(page, () => window.__minefield.sound().context === 'running' && window.__minefield.sound().playing);
const stopped = (page) => until(page, () => window.__minefield.sound().context === 'suspended' && !window.__minefield.sound().playing);
const shown = (page) => page.evaluate(() => ({
  first: !document.querySelector('#words .start').classList.contains('gone'),
  end: document.querySelector('#words .end.shown')?.textContent ?? '',
}));

async function beforeAndAfterTheFirstClick(page, out) {
  await newBoard(page);
  const before = await report(page);
  out.expect('the first words are there, and there is no AudioContext before a click', before.ready && before.context === null && (await shown(page)).first, `ready ${before.ready}, context ${before.context}`, 'make the AudioContext only inside a press, see wake() in src/sound/sound.js');
  await click(page, FIRST);
  out.expect('after a click the sound runs and the first words go', await running(page) && !(await shown(page)).first, `context ${(await report(page)).context}`, SEE);
  const peak = await loudness(page, 700);
  out.expect('something is heard after the click', peak > 0.001, `peak ${peak?.toFixed(3)}`, SEE);
}

const hide = (page, hidden) => page.evaluate((value) => {
  if (value) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  else delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

async function hidden(page, out) {
  await hide(page, true);
  const quiet = await stopped(page);
  await hide(page, false);
  out.expect('silent when hidden, and heard again when shown', quiet && await running(page), `stopped ${quiet}`, 'see settle() and audible() in src/sound/sound.js');
  await page.evaluate(() => window.__minefield.hand(true));
  const still = await stopped(page);
  await page.evaluate(() => window.__minefield.hand(false));
  out.expect('silent a second after the last picture', still && await running(page), `stopped ${still}`, 'see STILL in src/sound/sound.js');
}

async function theKey(page, out) {
  await page.keyboard.press('m');
  const off = await stopped(page);
  await page.reload();
  await page.waitForFunction(() => window.__minefield?.ready && window.__minefield.sound().ready);
  await newBoard(page);
  await click(page, FIRST);
  const after = await report(page);
  out.expect('M switches the sound off, and it stays off over a reload', off && !after.on && after.context === null, `stopped ${off}, after the reload on ${after.on}, context ${after.context}`, 'see toggle() and soundWanted() in src/sound/sound.js');
  await page.keyboard.press('m');
  out.expect('M switches it on again', await running(page), `context ${(await report(page)).context}`, SEE);
}

async function blocked(page, out) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
  const said = [];
  try {
    await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage is blocked'); } });
      window.AudioContext = class {
        constructor() {
          throw new Error('audio is blocked');
        }
      };
    });
    const other = await context.newPage();
    other.on('pageerror', (error) => said.push(error.message));
    other.on('console', (message) => {
      if (['error', 'warning'].includes(message.type()) && !/powerPreference/.test(message.text())) said.push(message.text());
    });
    await other.goto(page.url());
    try {
      // Longer than usual, because this is a second page loading beside the first one on the same card.
      await other.waitForFunction(() => window.__minefield?.ready && window.__minefield.sound().ready, null, { timeout: 90000 });
    } catch {
      throw new Error(`The page with storage and audio blocked did not get ready: ${said.join(' | ') || 'its console said nothing'}. Fix the first message.`);
    }
    await newBoard(other);
    await click(other, FIRST);
    await other.keyboard.press('m');
    await other.keyboard.press('m');
    const phase = (await state(other)).phase;
    out.expect('with storage and audio blocked the game plays, and says once that it has no sound', phase === 'playing' && said.length === 1 && /without sound/.test(said[0]), `${phase}, console: ${said.join(' | ') || 'nothing'}`, 'see quiet() and guarded() in src/sound/sound.js');
  } finally {
    await context.close();
  }
}

async function lose(page) {
  await newBoard(page);
  await click(page, FIRST);
  const { mines } = truthOf(SEED);
  await click(page, mines[0]);
  return mines;
}

async function aLostGame(page, out) {
  const mines = await lose(page);
  await until(page, (count) => window.__minefield.sound().blasts.length >= count, mines.length);
  const { blasts } = await report(page);
  const squares = blasts.map((blast) => blast.square).sort((a, b) => a - b);
  out.expect('a lost game asks for one blast for each mine that goes off', squares.join() === mines.join(), `${blasts.length} asked, ${mines.length} mines`, 'see blasts() in src/sound/cues.js');
  const eye = await page.evaluate(() => window.__minefield.eyePlace());
  let late = 0;
  let off = 0;
  for (const blast of blasts) {
    const [x, z] = await page.evaluate((square) => window.__minefield.place(square), blast.square);
    const delay = delayOf(Math.hypot(x - eye[0], eye[1], z - eye[2]));
    late = Math.max(late, Math.abs(blast.due - blast.at - delay));
    off = Math.max(off, Math.abs(blast.delay - delay));
  }
  out.expect('each blast within 20 ms of its moment and its distance', blasts.length > 0 && late <= LATE_MOST && off < 0.002, `${(late * 1000).toFixed(1)} ms late at the most, ${(off * 1000).toFixed(1)} ms off by distance`, 'see delayOf() in src/sound/blasts.js and far() in src/sound/mixer.js');
  out.expect('no two blasts in a row from the same recording', blasts.every((blast, i) => !i || blast.name !== blasts[i - 1].name), blasts.map((blast) => blast.name.slice(5)).join(''), 'see blastCues() in src/sound/blasts.js');
  await until(page, () => document.querySelector('#words .end.shown') !== null);
  const { landed } = await report(page);
  out.expect('the earth is heard coming down', landed > mines.length * 2000, `${landed} pieces heard landing`, 'see rowsOf() and landingsOf() in src/sound/rain.js');
  const { end } = await shown(page);
  out.expect('the words say how many went off', end.startsWith(`${mines.length} of ${mines.length} mines`), `"${end}"`, 'see endWords() in src/ui/words.js');
}

async function restartAfter(page, out, seconds) {
  await lose(page);
  const from = (await state(page)).now;
  await until(page, (at) => window.__minefield.state().now >= at, from + seconds);
  const before = (await report(page)).sounding;
  await page.keyboard.press('r');
  // Longer than the 50 ms the offline check holds it to, because the browser says a while later that a source has ended.
  await page.waitForFunction(() => window.__minefield.sound().sounding === 0, null, { timeout: ENDED_WITHIN }).catch(() => {});
  const after = await report(page);
  out.expect(`R ${seconds} s after a loss silences the blasts and the earth`, before > 0 && after.sounding === 0 && !(await shown(page)).end, `${before} sounding before, ${after.sounding} after`, 'see hush() in src/sound/mixer.js');
}

async function render(page, options) {
  const { data, ...made } = await page.evaluate((o) => window.__minefield.renderSound(o, true), options);
  const bytes = Buffer.from(data, 'base64');
  return { ...made, samples: new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2) };
}

const peakOf = (samples, from, to = samples.length / (2 * RATE)) => {
  let peak = 0;
  for (let i = Math.floor(from * RATE) * 2; i < Math.floor(to * RATE) * 2; i++) peak = Math.max(peak, Math.abs(samples[i] ?? 0));
  return peak / 32767;
};

const stepOf = (samples, from, to) => {
  let step = 0;
  for (let i = Math.floor(from * RATE) * 2; i < Math.floor(to * RATE) * 2; i++) step = Math.max(step, Math.abs(samples[i + 2] - samples[i]));
  return step / 32767;
};

async function offline(page, out) {
  await newBoard(page);
  const { mines } = truthOf(SEED);
  const lost = [[0.3, 'open', FIRST], [1, 'open', mines[0]]];
  for (const [view, zoom] of [['usual', 0], ['near', 0.8]]) {
    const whole = await render(page, { script: lost, seconds: 12, zoom });
    out.expect(`ten blasts stay under the ceiling in the ${view} view, at most 8 other voices`, whole.blasts.length === 10 && whole.peak < MOST_PEAK && whole.peak > 0.2 && whole.most <= 8, `${whole.blasts.length} blasts, peak ${whole.peak.toFixed(3)}, ${whole.most} voices`, 'see CEILING and LEVEL in src/sound/mixer.js');
  }
  for (const seconds of [0.7, 3]) {
    const at = 1 + seconds;
    // Without the drums, because the seconds counter rightly clicks back to nought.
    const cut = await render(page, { script: [...lost, [at, 'restart']], seconds: at + 2, bed: false, without: ['drum'] });
    const [before, after] = [peakOf(cut.samples, at - 0.3, at), peakOf(cut.samples, at + 1 / 60 + QUIET_AFTER)];
    out.expect(`nothing is left of a blast 50 ms after R ${seconds} s after it`, before > 0.01 && after < 0.001, `peak ${before.toFixed(3)} before, ${after.toFixed(4)} after`, 'see hush() in src/sound/mixer.js');
    const [fade, usual] = [stepOf(cut.samples, at - 0.005, at + 0.08), stepOf(cut.samples, at - 0.5, at - 0.005)];
    out.expect(`and it ends without a click (R at ${seconds} s)`, fade <= usual * 1.1, `largest step ${fade.toFixed(3)} in the fade, ${usual.toFixed(3)} before it`, 'ramp the gain down before stopping, see hush() in src/sound/mixer.js');
  }
  for (const name of ['blast1', 'blast2', 'blast3']) {
    const onset = await page.evaluate((value) => window.__minefield.onset(value), name);
    out.expect(`${name} starts at once as the page decodes it`, onset >= 0 && onset < 0.008, `${(onset * 1000).toFixed(1)} ms`, 'keep the mp3 header that says how much silence is in front, see write() in scripts/sound/cut.py');
  }
}

export async function sound(page, out) {
  await page.waitForFunction(() => window.__minefield.sound().ready);
  await beforeAndAfterTheFirstClick(page, out);
  await hidden(page, out);
  await aLostGame(page, out);
  await restartAfter(page, out, 0.7);
  await restartAfter(page, out, 3);
  await offline(page, out);
  await theKey(page, out);
  await blocked(page, out);
  const size = statSync(`${ROOT}dist/index.html`).size;
  out.expect('dist/index.html is under 30 MB', size < 30e6, `${(size / 1e6).toFixed(1)} MB`, 'look for large pictures or sounds in src/assets');
}
