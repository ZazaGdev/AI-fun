import { shakesPages } from '../../src/picture/pages.js';
import { FIRST_TRAIN } from '../../src/sim/levels/first-train.js';
import { READING_ROOM } from '../../src/sim/levels/reading-room.js';
import { requireCard } from '../chrome.mjs';
import { record, shortestWin } from '../fights.mjs';
import { traced } from '../moments.mjs';
import { GAME } from '../serve-frame.mjs';
import { middleOfScreen, until } from './shared.mjs';
import { othersLoad } from './speed.mjs';

const MOST_MS = 50;
const MOST_OTHERS_PERCENT = 20;
const PILOTS = 30;
const AFTER = 120;

const SIGHTS = {
  'the first throw': (event) => event.type === 'throw',
  'the first hit on a wall or shelf': (event) => event.type === 'end' && event.on === 'wall',
  'the first bot to break': (event) => event.type === 'fall',
  'the stacks setting off': (event) => event.type === 'turn',
  'the stacks open': (event) => event.type === 'open',
  'the first loose pages': (event) => event.type === 'end' && event.on === 'wall' && shakesPages(event),
};

function whole() {
  for (let pilot = 1; pilot <= PILOTS; pilot++) {
    const run = record(pilot, undefined, READING_ROOM);
    if (run.over !== 'won') continue;
    const { events } = traced(run, READING_ROOM);
    const found = Object.entries(SIGHTS).map(([name, test]) => [name, events.find(test)?.step]);
    if (found.every(([, step]) => step !== undefined)) return { run, found };
  }
  throw new Error(`No made-up player of ${PILOTS} won a fight of the reading room with a throw, a hit, the stacks and loose pages in it. Run npm test.`);
}

// From the page's own loop and not from a bench, or what the game does between two pictures would be left out.
const startLog = (page) => page.evaluate(() => {
  window.__frames = [];
  let last = performance.now();
  const tick = () => {
    const now = performance.now();
    window.__frames.push({ ms: now - last, ...window.__afterglow.frameState() });
    last = now;
    if (window.__frames.length < 20000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

const longest = (frames) => (frames.length ? Math.max(...frames.map((frame) => frame.ms)) : NaN);

function judge(out, name, ms, load) {
  const title = `${name}: no picture over ${MOST_MS} ms`;
  if (ms > MOST_MS && load > MOST_OTHERS_PERCENT) out.notRun(title, `${ms.toFixed(1)} ms while others used ${load} % of the card: run npm run check -- speed again when it is free`);
  else out.expect(title, ms <= MOST_MS, `${ms.toFixed(1)} ms, others used ${load} % of the card`, 'draw it once while the place is built: warm() in src/picture/picture.js and src/picture/prime.js; anything made at first use must be made there');
}

async function inTheRoom({ open, size }, out) {
  const { run, found } = whole();
  const page = await open(`${GAME}#check&2`);
  await page.waitForTimeout(1500);
  await requireCard(page);
  const load = await othersLoad(page);
  await page.evaluate(() => window.__afterglow.hold(false));
  await page.mouse.click(...middleOfScreen(size));
  await page.waitForTimeout(500);
  await startLog(page);
  await page.evaluate((inputs) => window.__afterglow.play(inputs), run.inputs);
  await until(page, (s) => s.mode === 'replay', run.real + 30);
  const frames = (await page.evaluate(() => window.__frames)).filter((frame) => frame.mode === 'playing');
  for (const [name, step] of found) judge(out, name, longest(frames.filter((frame) => frame.steps >= step - 2 && frame.steps <= step + AFTER)), load);
  out.note(`the reading room, ${frames.length} pictures of a new page: the longest of the whole fight ${longest(frames).toFixed(1)} ms`);
  await page.context().close();
}

async function behindThePage({ open, size }, out) {
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(1500);
  const load = await othersLoad(page);
  await page.evaluate(() => window.__afterglow.hold(false));
  await page.mouse.click(...middleOfScreen(size));
  const win = shortestWin(24, FIRST_TRAIN);
  await page.evaluate((inputs) => window.__afterglow.play(inputs), win.inputs);
  await until(page, (s) => s.mode === 'replay', win.real + 30);
  await page.evaluate(() => window.__afterglow.stopFeeding());
  await until(page, (s) => s.replayClock > 0.8, 15);
  await startLog(page);
  await page.mouse.click(...middleOfScreen(size));
  await until(page, (s) => s.mode === 'playing', 10);
  await page.waitForTimeout(1000);
  const frames = await page.evaluate(() => window.__frames);
  const shown = frames.findIndex((frame) => frame.mode === 'page' && frame.opacity >= 1);
  const gives = frames.findIndex((frame, i) => i > shown && (frame.mode === 'playing' || frame.opacity < 1));
  judge(out, 'the first pictures as the white page gives way', longest(frames.slice(gives)), load);
  out.note(`behind the white page, where the room is built, the longest picture was ${longest(frames.slice(0, gives)).toFixed(0)} ms`);
  await page.context().close();
}

export async function firstSights(browser, out) {
  await behindThePage(browser, out);
  await inTheRoom(browser, out);
}
