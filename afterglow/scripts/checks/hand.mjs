import { eventsOf, middleOfScreen, stateOf, until } from './shared.mjs';

const MOST_RESTART_MS = 100;
const INPUT = 'see src/play/input.js and the frame loop in src/main.js';
const SOUND = 'see settle() in src/sound/sound.js';

// The game's own listener was added first, so this one hears what it left of the event.
const listenForMenu = (frame) => frame.evaluate(() => {
  window.__menu = [];
  window.addEventListener('contextmenu', (event) => window.__menu.push(event.defaultPrevented));
});

export async function rightButton(page, frame, size, out, where) {
  await listenForMenu(frame);
  const before = await stateOf(frame);
  const thrown = (await eventsOf(frame, 'throw')).length;
  await page.mouse.click(...middleOfScreen(size), { button: 'right' });
  const after = await until(frame, (s) => s.held === null, 3);
  const throws = (await eventsOf(frame, 'throw')).length - thrown;
  out.expect(`${where}: the right button throws the gun`, before.held !== null && after.held === null && throws === 1, `${before.held} rounds in the hand, then ${after.held ?? 'no gun'}, ${throws} throws`, `the press must carry throw: ${INPUT}, and playStep in src/play/loop.js`);
  const menu = await frame.evaluate(() => window.__menu);
  const title = `${where}: the right button opens no menu of the browser`;
  if (!menu.length && before.locked) out.notRun(title, 'headless Chrome sends no contextmenu event while the mouse is locked; the locked frame, without a lock, covers it');
  else out.expect(title, menu.length > 0 && menu.every(Boolean), menu.length ? `default prevented ${menu.join(', ')}` : 'no contextmenu event came', 'preventDefault on contextmenu in src/play/input.js');
}

export async function playByHand(page, where, size, out, mustLock) {
  const { width, height } = size;
  await page.waitForTimeout(1200);
  await page.mouse.move(width * 0.15, height * 0.2);
  await page.mouse.move(width * 0.8, height * 0.7, { steps: 12 });
  // Before anything is evaluated in the frame, because Chrome counts that as a press of the visitor.
  await page.mouse.click(...middleOfScreen(size));
  await page.waitForTimeout(600);
  const frame = page.frames()[where === 'frame' ? 1 : 0];
  let state = await stateOf(frame);
  out.expect(`${where}: a click begins, without a shot`, state.mode === 'playing' && state.shots === 0, `${state.mode}, ${state.shots} shots`, 'click() in src/play/loop.js must say it used the click');
  out.expect(`${where}: the fight begins looking at the first bullet, wherever the mouse was before`, Math.abs(state.player.yaw) < 0.05, state.player.yaw.toFixed(2), 'turns() in src/main.js must keep the mouse from turning before the fight');
  out.expect(`${where}: the sound begins with the click`, state.audio === 'running', state.audio, 'sound.click() in src/main.js onClick');
  if (mustLock === false) out.expect(`${where}: there is no mouse lock`, !state.locked, state.locked, 'mayLock in src/main.js');
  else out.expect(`${where}: the click takes the mouse lock`, state.locked, state.locked, 'see lock() in src/play/input.js and mayLock in src/main.js');

  await page.keyboard.down('w');
  await page.waitForTimeout(400);
  await page.keyboard.up('w');
  let next = await stateOf(frame);
  out.expect(`${where}: W moves`, state.player.z - next.player.z > 0.8, `${(state.player.z - next.player.z).toFixed(2)} m`, `MOVES in src/play/input.js; ${INPUT}`);

  state = next;
  await page.mouse.move(width / 2 + 120, height / 2, { steps: 8 });
  await page.waitForTimeout(200);
  next = await stateOf(frame);
  out.expect(`${where}: the mouse turns`, next.player.yaw < state.player.yaw - 0.1, (next.player.yaw - state.player.yaw).toFixed(2), INPUT);

  if (!next.locked) {
    await page.mouse.move(width - 30, height / 2);
    await page.waitForTimeout(150);
    state = await stateOf(frame);
    await page.waitForTimeout(500);
    next = await stateOf(frame);
    out.expect(`${where}: without a lock the view goes on turning at the edge`, next.player.yaw < state.player.yaw - 0.4, (next.player.yaw - state.player.yaw).toFixed(2), 'edgePull in src/play/input.js');
    await page.mouse.move(width / 2, height / 2);
  }

  await page.mouse.down();
  // One look at a fixed moment misses the shot when other work slows the PC.
  state = await until(frame, (s) => s.voices > 0 && s.heard.peak > 0.3, 1);
  out.expect(`${where}: the shot is heard`, state.voices > 0 && state.heard.peak > 0.3, `${state.voices} voices, peak ${state.heard.peak.toFixed(2)}`, 'see cues() in src/sound/cues.js and play() in src/sound/sound.js');
  await page.waitForTimeout(400);
  await page.mouse.up();
  next = await stateOf(frame);
  out.expect(`${where}: a click fires once, also when held`, next.shots === 1 && next.held === 3, `${next.shots} shots, ${next.held} rounds`, `one press per mousedown: ${INPUT}`);

  await rightButton(page, frame, size, out, `${where}${next.locked ? ' with the mouse lock' : ' without a mouse lock'}`);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  state = await stateOf(frame);
  out.expect(`${where}: Esc pauses`, state.mode === 'paused', state.mode, 'onPause in src/play/input.js and pause() in src/play/loop.js');
  out.expect(`${where}: silent when paused`, state.audio === 'suspended' && state.heard.now < 0.01, `${state.audio}, ${state.heard.now.toFixed(3)}`, SOUND);
  await page.mouse.move(width / 2 + 200, height / 2, { steps: 8 });
  await page.waitForTimeout(1200);
  await page.mouse.click(...middleOfScreen(size));
  await page.waitForTimeout(400);
  next = await stateOf(frame);
  out.expect(`${where}: the view stands while paused`, Math.abs(next.player.yaw - state.player.yaw) < 0.05, (next.player.yaw - state.player.yaw).toFixed(2), 'turns() in src/main.js');
  out.expect(`${where}: a click goes on without a shot`, next.mode === 'playing' && next.shots === state.shots && next.audio === 'running', `${next.mode}, ${next.shots} shots, ${next.audio}`, 'click() in src/play/loop.js');

  await page.keyboard.press('r');
  next = await until(frame, (s) => s.restartMs !== null);
  out.expect(`${where}: R restarts within ${MOST_RESTART_MS} ms`, next.restartMs !== null && next.restartMs < MOST_RESTART_MS && next.shots === 0 && next.held === 4, `${next.restartMs?.toFixed(1)} ms, ${next.held} rounds`, 'again() in src/main.js and src/play/loop.js');

  const before = next.locked;
  await page.keyboard.press('Escape');
  // Chrome refuses the lock for a good second after Esc.
  await page.waitForTimeout(1700);
  await page.keyboard.press('r');
  await page.waitForTimeout(400);
  next = await stateOf(frame);
  out.expect(`${where}: R out of the pause plays with the mouse as before`, next.mode === 'playing' && next.locked === before, `${next.mode}, ${next.locked ? 'locked' : 'not locked'}`, 'onAgain in src/play/input.js must take the lock again');

  await page.keyboard.press('m');
  await page.waitForTimeout(500);
  state = await stateOf(frame);
  await page.keyboard.press('m');
  await page.waitForTimeout(500);
  next = await stateOf(frame);
  out.expect(`${where}: M turns the sound off and on`, state.audio === 'suspended' && next.audio === 'running', `${state.audio}, ${next.audio}`, SOUND);

  await frame.evaluate(() => window.__afterglow.hold(true));
  await page.waitForTimeout(1700);
  state = await stateOf(frame);
  await frame.evaluate(() => window.__afterglow.hold(false));
  await page.waitForTimeout(400);
  next = await stateOf(frame);
  out.expect(`${where}: silent when the pictures stop`, state.audio === 'suspended' && next.audio === 'running', `${state.audio}, then ${next.audio}`, SOUND);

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
  out.expect(`${where}: silent and paused when hidden`, state.audio === 'suspended' && state.mode === 'paused', `${state.audio}, ${state.mode}`, `${SOUND}; release() in src/play/input.js`);
}
