import { FIRST, SEED, click, frames, newBoard, state, truthOf } from './shared.mjs';

const MOST_RESTART_MS = 300;
const FIX = 'see restart() and the key handler in src/main.js, and restart() in src/play/stage.js';

async function pressR(page, out, when) {
  const before = await state(page);
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__minefield.state().restartMs !== null, null, { timeout: 5000 }).catch(() => {});
  const now = await state(page);
  const whole = now.phase === 'fresh' && !now.open.length && !now.flagged.length && now.inAir === 0 && now.seconds === 0 && now.seed !== before.seed;
  out.expect(`R ${when} gives a new field within ${MOST_RESTART_MS} ms`, whole && now.restartMs !== null && now.restartMs < MOST_RESTART_MS, `${now.restartMs?.toFixed(1) ?? 'no picture'} ms, ${now.phase}, ${now.open.length} open, ${now.flagged.length} flags, ${now.inAir} in the air`, FIX);
}

export async function pageRules(page, out) {
  await newBoard(page);
  await click(page, FIRST);
  await page.waitForFunction(() => window.__minefield.state().inAir > 0);
  await page.waitForTimeout(200);
  await pressR(page, out, 'in the middle of the flight');
  await click(page, FIRST);
  out.expect('the new field takes a click at once', (await state(page)).phase === 'playing', '', FIX);

  await newBoard(page);
  await click(page, FIRST);
  const { mines } = truthOf(SEED);
  await click(page, mines[0]);
  await page.waitForTimeout(300);
  await pressR(page, out, 'while the sods of a lost game fly');
  await click(page, 0, 'right');
  await pressR(page, out, 'with a flag set');

  await page.evaluate(() => {
    window.__menus = [];
    addEventListener('contextmenu', (event) => window.__menus.push(event.defaultPrevented));
  });
  await click(page, 4, 'right');
  await page.mouse.click(30, 30, { button: 'right' });
  await frames(page);
  const menus = await page.evaluate(() => window.__menus);
  out.expect('no context menu, on the field or beside it', menus.length === 2 && menus.every(Boolean), `${menus.filter(Boolean).length} of ${menus.length} stopped`, 'keep the contextmenu handler in src/main.js on the whole window');

  out.notRun('silent when hidden', 'there is no sound before chunk 2: add the check with the sound');
  out.notRun('the bell gives a new field', 'the board with the bell is chunk 2: add the check with the bell');
}
