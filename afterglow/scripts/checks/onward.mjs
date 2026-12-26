import { FIRST_TRAIN } from '../../src/sim/levels/first-train.js';
import { READING_ROOM } from '../../src/sim/levels/reading-room.js';
import { shortestWin } from '../fights.mjs';
import { lookingAt } from '../moments.mjs';
import { GAME } from '../serve-frame.mjs';
import { changedPoints } from './page.mjs';
import { eventsOf, middleOfScreen, stateOf, until } from './shared.mjs';

const LOOP = 'click() and onward() in src/play/loop.js';

const textOf = (page, selector) => page.evaluate((name) => document.querySelector(name)?.textContent ?? '', selector);

async function winAndGoOn(page, size, level, when) {
  const win = shortestWin(24, level);
  await page.evaluate((inputs) => window.__afterglow.play(inputs), win.inputs);
  await until(page, (s) => s.mode === 'replay', win.real + 20);
  await page.evaluate(() => window.__afterglow.stopFeeding());
  await until(page, (s) => (when === 'after' ? s.mode === 'after' : s.replayClock > 0.8), win.time + 15);
  const told = await textOf(page, '.told .hint');
  await page.mouse.click(...middleOfScreen(size));
  return told;
}

async function onThePage(page, size, out) {
  await page.waitForTimeout(600);
  const state = await stateOf(page);
  const words = await textOf(page, '.screen.page');
  const opacity = await page.evaluate(() => window.__afterglow.frameState().opacity);
  out.expect('a click after the won fight brings up the white page with the next place\'s name', state.mode === 'page' && state.level === 'Reading room' && opacity > 0.9 && words.includes('Reading room') && words.includes('Noon.'), `${state.mode}, ${state.level}, opacity ${opacity}, "${words}"`, `${LOOP}; page() in src/ui/ui.js`);
  await page.keyboard.down('w');
  await page.mouse.click(...middleOfScreen(size));
  await page.mouse.click(...middleOfScreen(size), { button: 'right' });
  await page.keyboard.press('r');
  await page.keyboard.up('w');
  const during = await stateOf(page);
  out.expect('the sound is still while the white page is up', during.audio === 'suspended' && during.heard.now < 0.01, `${during.audio}, ${during.heard.now.toFixed(3)}`, 'sound.frame in src/main.js');
  out.expect('the white page lets nothing through: no step runs on it', during.mode === 'page' && during.steps === 0, `${during.mode}, ${during.steps} steps`, LOOP);
}

async function secondPlace(page, size, out) {
  let state = await until(page, (s) => s.mode === 'playing', 5);
  await page.waitForTimeout(200);
  state = await stateOf(page);
  const thrown = await eventsOf(page, 'throw');
  const { start } = READING_ROOM;
  out.expect('the reading room begins untouched by what was pressed on the page, the lock kept', state.mode === 'playing' && state.locked && state.kind === 'book' && !thrown.length && state.shots === 0 && Math.hypot(state.at.x - start.x, state.at.z - start.z) < 0.05, `${state.mode}, ${state.locked ? 'locked' : 'not locked'}, ${state.kind}, ${thrown.length} throws, at ${state.at.x.toFixed(2)}, ${state.at.z.toFixed(2)}`, `${LOOP}; the frame loop in src/main.js`);
  out.expect('the sound is heard again', state.audio === 'running', state.audio, 'settle() in src/sound/sound.js');
  await page.evaluate(() => window.__afterglow.calm(true));
  await page.keyboard.down('w');
  await page.waitForTimeout(300);
  await page.keyboard.up('w');
  await page.mouse.move(size.width / 2 + 120, size.height / 2, { steps: 6 });
  await page.waitForTimeout(200);
  const moved = await stateOf(page);
  out.expect('the reading room is walked and looked about in', state.at.z - moved.at.z > 0.5 && Math.abs(moved.player.yaw) > 0.1, `${(state.at.z - moved.at.z).toFixed(2)} m, yaw ${moved.player.yaw.toFixed(2)}`, 'src/play/input.js and src/main.js');
  await page.keyboard.press('r');
  state = await until(page, (s) => s.restartMs !== null);
  out.expect('R plays the same place again', state.level === 'Reading room' && state.mode === 'playing' && state.steps < 100, `${state.level}, ${state.mode}`, 'restart() in src/play/loop.js');
}

async function cardLost(page, out) {
  const camera = lookingAt([-8.3, 2.5, 5.1], [2, 0.2, -0.6]);
  const picture = async () => {
    await page.evaluate((view) => window.__afterglow.moment([], 0, view), { camera, mode: 'none', armed: false });
    await page.waitForTimeout(150);
    return page.screenshot();
  };
  const before = await picture();
  await page.evaluate(() => window.__afterglow.loseCard());
  await page.waitForTimeout(500);
  const share = await changedPoints(page, before, await picture());
  out.expect('after the card was lost in the reading room it comes back the same', share < 0.002, `${(share * 100).toFixed(2)} % of the points differ`, 'see webglcontextrestored in src/picture/picture.js');
  await page.evaluate(() => window.__afterglow.hold(false));
}

export async function onward({ open, size }, out) {
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(900);
  await page.mouse.click(...middleOfScreen(size));
  await page.waitForTimeout(400);
  const told = await winAndGoOn(page, size, FIRST_TRAIN, 'after');
  out.expect('the won first train says that a click leads to the reading room', told.includes('reading room'), told, 'PLACES in src/ui/words.js');
  await onThePage(page, size, out);
  await secondPlace(page, size, out);
  await cardLost(page, out);
  const { programs } = await stateOf(page);
  const skip = await winAndGoOn(page, size, READING_ROOM, 'replay');
  out.expect('during the replay the click to go on is told', skip.startsWith('Click to go on'), skip, 'SKIP in src/ui/words.js and show() in src/ui/ui.js');
  let state = await until(page, (s) => s.mode === 'page', 3);
  await page.waitForTimeout(600);
  const words = await textOf(page, '.screen.page');
  out.expect('after the reading room a click leads to the first train', state.level === 'First train' && words.includes('First train') && words.includes('Morning.'), `${state.level}, "${words}"`, LOOP);
  state = await until(page, (s) => s.mode === 'playing', 5);
  out.expect('the first train begins anew with its gun, the lock kept and no shader built', state.mode === 'playing' && state.locked && state.held === 4 && state.programs === programs, `${state.mode}, ${state.locked ? 'locked' : 'not locked'}, ${state.held} rounds, programs ${programs} then ${state.programs}`, LOOP);
}
