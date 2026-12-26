import { shakesPages } from '../../src/picture/pages.js';
import { CLOCK } from '../../src/picture/library/clock.js';
import { READING_ROOM } from '../../src/sim/levels/reading-room.js';
import { record, shortestWin } from '../fights.mjs';
import { lookingAt, traced } from '../moments.mjs';
import { GAME } from '../serve-frame.mjs';
import { middleOf } from './entrances.mjs';
import { changedPoints } from './page.mjs';
import { eventsOf, middleOfScreen, restartsWhole, stateOf, until } from './shared.mjs';

const PILOTS = 30;
const AISLE = -1.7;
const STACKS = 'see movePlayer in src/sim/player.js, solidsOf in src/sim/level.js and turn.shut in src/sim/levels/reading-room.js';

function arriving() {
  for (let pilot = 1; pilot <= PILOTS; pilot++) {
    const run = record(pilot, undefined, READING_ROOM);
    if (run.over !== 'won') continue;
    const full = traced(run, READING_ROOM);
    const turn = full.events.find((event) => event.type === 'turn');
    const open = full.events.find((event) => event.type === 'open');
    const pages = full.events.find((event) => event.type === 'end' && event.on === 'wall' && shakesPages(event));
    if (!turn || !open || !pages) continue;
    const bot = full.events.filter((event) => event.type === 'in' && event.door?.startsWith('aisle'))
      .map((event) => full.rows[open.step - 1].bots[event.bot]).find((each) => each?.alive && each.z < -6.6);
    if (bot) return { inputs: run.inputs, shut: turn.step - 1, open: open.step, x: bot.x, pages };
  }
  throw new Error(`No made-up player of ${PILOTS} won a fight of the reading room with a bot standing in an aisle as the stacks rest. Run npm test.`);
}

async function walk(page, key, done, seconds) {
  await page.keyboard.down(key);
  const state = await until(page, done, seconds);
  await page.keyboard.up(key);
  return state;
}

async function intoAisle(page) {
  await page.evaluate((x) => { window.__afterglow.calm(true); window.__afterglow.stand(x, -2.8); }, AISLE);
  await page.keyboard.down('w');
  await page.waitForTimeout(700);
  await page.keyboard.up('w');
  return (await stateOf(page)).at.z;
}

async function bookAndGun(page, size, out) {
  let state = await stateOf(page);
  out.expect('#2 begins in the reading room, at its start screen', state.level === 'Reading room' && state.mode === 'start', `${state.level}, ${state.mode}`, 'see from in src/main.js');
  const middle = middleOfScreen(size);
  await page.mouse.click(...middle);
  await page.evaluate(() => window.__afterglow.calm());
  await page.waitForTimeout(300);
  state = await stateOf(page);
  const hint = await page.evaluate(() => !document.querySelector('.throwit').hidden);
  out.expect('one begins with a book in the hand and "throw it"', state.kind === 'book' && state.held === 0 && hint, `${state.kind ?? 'nothing'}, hint ${hint ? 'shown' : 'hidden'}`, 'level.hand in src/sim/levels/reading-room.js and src/ui/hint.js');
  await page.mouse.click(...middle);
  state = await until(page, (s) => s.kind === null, 3);
  const thrown = await eventsOf(page, 'throw');
  out.expect('the left button throws the book', state.kind === null && thrown.length === 1 && thrown[0].item === 'book' && state.shots === 0, `${state.kind ?? 'empty hand'}, ${thrown.length} throws`, 'fight.step in src/sim/fight.js');

  await page.keyboard.press('r');
  await page.evaluate(() => { window.__afterglow.calm(true); window.__afterglow.handsEmpty(); window.__afterglow.stand(-3.6, -0.5); });
  state = await walk(page, 'a', (s) => s.held !== null, 4);
  const taken = await eventsOf(page, 'take');
  out.expect('the gun on the desk is taken by walking over it', state.kind === 'gun' && state.held === 3 && taken.some((event) => event.item === 'gun'), `${state.kind ?? 'nothing'} with ${state.held ?? 'no'} rounds at ${state.at.x.toFixed(1)}, ${state.at.z.toFixed(1)}`, 'takeGun in src/sim/guns.js, the guns of src/sim/levels/reading-room.js');
}

async function stacks(page, out) {
  await page.keyboard.press('r');
  const before = await intoAisle(page);
  out.expect('one cannot walk into the stacks while they stand shut', before > -3.4, `z ${before.toFixed(2)} after walking north from -2.8`, STACKS);
  const from = Date.now();
  let opened = [];
  while (!opened.length && Date.now() - from < 60000) {
    // To and fro, because time all but stands while one does.
    for (const key of ['a', 'd']) {
      await page.keyboard.down(key);
      await page.waitForTimeout(350);
      await page.keyboard.up(key);
    }
    opened = await eventsOf(page, 'open');
  }
  const after = await intoAisle(page);
  out.expect('once they have rolled apart one walks into an aisle', opened.length === 1 && after < -4.2, `${opened.length ? 'open' : 'never opened'}, z ${after.toFixed(2)}`, STACKS);
  await restartsWhole(page, page, out, 'in the reading room');
  const again = await intoAisle(page);
  out.expect('after R the stacks stand shut again', again > -3.4, `z ${again.toFixed(2)}`, STACKS);
}

async function seen(page, size, run, out) {
  const camera = lookingAt([run.x, 1.5, -2.4], [run.x, 1.2, -7.6]);
  const told = (found) => `${found.orange} orange points, mean ${found.mean.join(' ')}`;
  const shut = await middleOf(page, size, run.inputs, run.shut, camera);
  out.expect('the stacks stand shut and no bot is seen where an aisle will be', shut.orange < 30, told(shut), 'createStacks in src/picture/library/stacks.js');
  const open = await middleOf(page, size, run.inputs, run.open, camera);
  out.expect('the stacks stand open and a bot is seen at the end of an aisle', open.orange > 300, told(open), 'stackPose in src/picture/library/stacks.js, figures.update in src/picture/figures.js');
}

async function replayed(page, out) {
  const win = shortestWin(24, READING_ROOM);
  const textOf = (selector) => page.evaluate((name) => document.querySelector(name)?.textContent ?? '', selector);
  await page.evaluate(() => window.__afterglow.hold(false));
  await page.evaluate((inputs) => window.__afterglow.play(inputs), win.inputs);
  let state = await until(page, (s) => s.mode === 'replay', win.real + 20);
  out.expect('the made-up player wins the reading room and the replay begins by itself', state.mode === 'replay', state.mode, 'frame() in src/play/loop.js');
  await page.evaluate(() => window.__afterglow.stopFeeding());
  state = await until(page, (s) => s.mode === 'after', state.time * 3 + 10);
  const [first, again] = await page.evaluate(() => [window.__afterglow.events('first'), window.__afterglow.events('replay')]);
  out.expect('its replay comes to its end with the same events', state.mode === 'after' && first === again && first.length > 1000, `${state.mode}, ${JSON.parse(first).length} and ${JSON.parse(again ?? '[]').length} events`, 'src/play/replay.js must be given the level: startReplay in src/play/loop.js');
  const words = [await textOf('.told .score'), await textOf('.told .hint')];
  out.expect('the score speaks of noon and a click leads to the first train', words[0].includes('noon') && words[1].includes('first train'), words.join(' | '), 'PLACES in src/ui/words.js');
  return state;
}

async function clockAndPages(page, size, run, out) {
  const [x, y] = CLOCK.at;
  const camera = lookingAt([x, 3, -0.8], [x, y, CLOCK.at[2]]);
  const clip = { x: size.width / 2 - 120, y: size.height / 2 - 120, width: 240, height: 240 };
  const at = async (time) => {
    await page.evaluate((view) => window.__afterglow.moment([], 0, view), { camera, time, mode: 'none', armed: false });
    await page.waitForTimeout(150);
    return page.screenshot({ clip });
  };
  const [a, b, c] = [await at(0.2), await at(0.8), await at(1.3)];
  const points = async (one, two) => Math.round((await changedPoints(page, one, two)) * clip.width * clip.height);
  const [within, across] = [await points(a, b), await points(a, c)];
  out.expect('the hands of the clock stand within a second of world time and jump at the next', within < 20 && across > 80, `${within} points changed within a second, ${across} across it`, 'clockHands in src/picture/library/clock.js and where its hands are updated');
  const count = async (step) => {
    await page.evaluate(([inputs, to]) => window.__afterglow.moment(inputs, to, { armed: false }), [run.inputs.slice(0, step), step]);
    return page.evaluate(() => window.__afterglow.drawn('pages'));
  };
  const none = await count(run.pages.step - 1);
  const some = await count(run.pages.step + 120);
  out.expect('a hit on books shakes loose pages out of them', none === 0 && some >= 3, `${none} pages before it, ${some} after`, 'createPages in src/picture/pages.js');
}

export async function room({ open, size }, out) {
  const run = arriving();
  const page = await open(`${GAME}#check&2`);
  await page.waitForTimeout(900);
  const { programs } = await stateOf(page);
  await bookAndGun(page, size, out);
  await stacks(page, out);
  await seen(page, size, run, out);
  await clockAndPages(page, size, run, out);
  const state = await replayed(page, out);
  out.expect('no shader is built in the middle of a game of the reading room', programs > 0 && state.programs === programs, `${programs} at the start, ${state.programs} after`, 'see warm() in src/picture/picture.js and src/picture/prime.js');
}
