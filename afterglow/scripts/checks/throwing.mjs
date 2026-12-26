import { GAME } from '../serve-frame.mjs';
import { eventsOf, middleOfScreen, restartsWhole, stateOf, until } from './shared.mjs';

// The gun on the kiosk's counter, because the way to it from the start is open floor. Guns are numbered in the level's order.
const COUNTER = { gun: 0, x: -5 };

const hintShown = (page) => page.evaluate(() => !document.querySelector('.throwit').hidden);

async function walk(page, key, frame, done, seconds) {
  await page.keyboard.down(key);
  const state = await until(frame, done, seconds);
  await page.keyboard.up(key);
  return state;
}

export async function throwing({ open, size }, out) {
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(900);
  const middle = middleOfScreen(size);
  await page.mouse.click(...middle);
  await page.evaluate(() => window.__afterglow.calm());

  out.expect('no "throw it" with rounds in the gun', !(await hintShown(page)), '', 'see src/ui/hint.js');
  let state = await stateOf(page);
  for (let left = 3; left >= 0; left--) {
    // Longer than the gun needs to be ready for one who stands still.
    await page.waitForTimeout(1200);
    await page.mouse.click(...middle);
    state = await until(page, (s) => s.held === left, 2);
  }
  await page.waitForTimeout(300);
  out.expect('four clicks empty the gun, and "throw it" shows', state.held === 0 && state.shots === 4 && (await hintShown(page)), `${state.held} rounds, ${state.shots} shots`, 'see src/ui/hint.js and hand() in src/ui/ui.js');

  await page.mouse.click(...middle);
  state = await until(page, (s) => s.held === null, 3);
  const thrown = await eventsOf(page, 'throw');
  out.expect('the left button throws an empty gun', state.held === null && thrown.length === 1 && state.shots === 4, `${state.held ?? 'no gun'}, ${thrown.length} throws, ${state.shots} shots`, 'fight.step in src/sim/fight.js throws on a trigger with no rounds; playStep in src/play/loop.js must pass the press on');
  await page.waitForTimeout(200);
  out.expect('"throw it" goes with the gun', !(await hintShown(page)), '', 'see src/ui/hint.js');

  state = await walk(page, 'a', page, (s) => s.player.x < COUNTER.x + 0.4 || s.held !== null, 4);
  state = state.held !== null ? state : await walk(page, 'w', page, (s) => s.held !== null, 4);
  const taken = (await eventsOf(page, 'take')).map((event) => event.gun);
  out.expect('a gun is taken by walking over it', state.held === 4 && taken.includes(COUNTER.gun), `${state.held ?? 'no gun'}, at ${state.player.x.toFixed(1)}, ${state.player.z.toFixed(1)}, took ${taken.join() || 'nothing'}`, 'takeGun in src/sim/guns.js, GUN.reach in src/sim/feel.js');

  await page.evaluate(() => window.__afterglow.emptyHanded());
  await page.waitForTimeout(300);
  out.expect('"throw it" does not come back at the next empty gun', !(await hintShown(page)), '', 'createThrowHint in src/ui/hint.js shows it once');

  await restartsWhole(page, page, out, 'in the fight');
}
