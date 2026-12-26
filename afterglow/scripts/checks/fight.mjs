import { quickLoss, shortestWin } from '../fights.mjs';
import { GAME } from '../serve-frame.mjs';
import { middleOfScreen, restartsWhole, stateOf, until } from './shared.mjs';

const textOf = (page, name) => page.evaluate((selector) => {
  const found = document.querySelector(selector);
  return found && found.getClientRects().length ? found.textContent : '';
}, name);

export async function fight({ open, size }, out) {
  const win = shortestWin();
  const loss = quickLoss();
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(900);
  const atStart = (await stateOf(page)).programs;

  await page.evaluate((inputs) => window.__afterglow.play(inputs), loss.inputs);
  let state = await until(page, (s) => s.mode === 'dead', loss.real + 10);
  const told = await textOf(page, '.dead .go');
  out.expect('a hit ends the try and says how to go on', state.mode === 'dead' && told.length > 0, `${state.mode}, "${told}"`, 'show() in src/ui/ui.js, the dead screen in src/ui/style.css');
  await page.evaluate(() => window.__afterglow.stopFeeding());
  await page.waitForTimeout(500);
  await page.mouse.click(...middleOfScreen(size));
  state = await until(page, (s) => s.restartMs !== null);
  out.expect('a click begins a new try at once, without a shot', state.mode === 'playing' && state.shots === 0 && state.restartMs < 100, `${state.mode}, ${state.restartMs?.toFixed(1)} ms`, 'click() in src/play/loop.js');

  await page.evaluate((inputs) => window.__afterglow.play(inputs), win.inputs);
  state = await until(page, (s) => s.mode === 'replay', win.real + 20);
  out.expect('the made-up player wins on the page and the replay begins by itself', state.mode === 'replay', state.mode, 'frame() in src/play/loop.js');
  const from = Date.now();
  await page.evaluate(() => window.__afterglow.stopFeeding());
  const length = state.time;
  state = await until(page, (s) => s.mode === 'after', length * 3 + 10);
  const lasted = (Date.now() - from) / 1000;
  const world = state.time;
  out.expect('the replay comes to its end', state.mode === 'after', state.mode, 'src/play/replay.js');
  out.expect('it lasts as long as the world time of the fight, within 5 %', Math.abs(lasted / world - 1) < 0.05, `${lasted.toFixed(2)} s for ${world.toFixed(2)} s of world time`, 'advance() in src/play/replay.js; on a loaded card run npm run check -- fight alone');
  const [first, again] = await page.evaluate(() => [window.__afterglow.events('first'), window.__afterglow.events('replay')]);
  out.expect('the replay has the same events as the fight', first === again && first.length > 1000, `${JSON.parse(first).length} and ${JSON.parse(again ?? '[]').length} events`, 'every input must be recorded, the throw too: src/play/loop.js and src/play/replay.js');
  const words = [await textOf(page, '.told .score'), await textOf(page, '.told .hint')];
  out.expect('after the replay the score and how to go on are told', words.every((text) => text.length > 0), words.join(' | '), 'show() in src/ui/ui.js');
  out.note(`fight: ${state.score.real.toFixed(2)} s for the player, ${state.score.light.toFixed(2)} s of morning; replay ${lasted.toFixed(2)} s`);
  out.expect('every shader is built at the start, none in the middle of a game', atStart > 0 && state.programs === atStart, `${atStart} at the start, ${state.programs} after a fight and its replay`, 'what is first drawn later must be in a scene that renderer.compile is given in createPicture, src/picture/picture.js');
  await restartsWhole(page, page, out, 'after a won fight');
}
