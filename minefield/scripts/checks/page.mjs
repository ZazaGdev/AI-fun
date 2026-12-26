import { lockedFrame } from './frame.mjs';
import { loading } from './loading.mjs';
import { FIRST, SEED, click, frames, newBoard, state, truthOf } from './shared.mjs';

const MOST_RESTART_MS = 300;
const FIX = 'see restart() and the key handler in src/main.js, and restart() in src/play/stage.js';

async function newField(page, out, title, act, fix = FIX) {
  const before = await state(page);
  await act();
  await page.waitForFunction(() => window.__minefield.state().restartMs !== null, null, { timeout: 5000 }).catch(() => {});
  const now = await state(page);
  const whole = now.phase === 'fresh' && !now.open.length && !now.flagged.length && now.inAir === 0 && now.seconds === 0 && now.seed !== before.seed;
  const rang = now.rung !== null && now.rung !== before.rung;
  out.expect(`${title} gives a new field within ${MOST_RESTART_MS} ms and rings the bell`, whole && rang && now.restartMs !== null && now.restartMs < MOST_RESTART_MS, `${now.restartMs?.toFixed(1) ?? 'no picture'} ms, ${now.phase}, ${now.open.length} open, ${now.flagged.length} flags, ${now.inAir} in the air, ${rang ? 'rung' : 'not rung'}`, fix);
}

const pressR = (page, out, when) => newField(page, out, `R ${when}`, () => page.keyboard.press('r'));

const nothing = ({ craters, pieces, clouds }) => !craters && !pieces && !clouds;
const said = ({ craters, pieces, clouds }) => `${craters} craters, ${pieces} pieces, ${clouds} clouds`;
const CLEAR_FIX = 'see restart() in src/play/stage.js, setCraters() in src/field/soil.js and the update() of src/blast/earth.js, plume.js and field/dust.js';

async function afterABlast(page, out, seconds) {
  await newBoard(page);
  await click(page, FIRST);
  const { mines } = truthOf(SEED);
  await click(page, mines[0]);
  await page.waitForTimeout(seconds * 1000);
  const before = (await state(page)).thrown;
  out.expect(`a blast has left something ${seconds} s after a loss`, before.craters > 0 && before.pieces > 0, said(before), CLEAR_FIX);
  await pressR(page, out, `${seconds} s after a loss`);
  await frames(page, 3);
  const left = (await state(page)).thrown;
  out.expect(`R ${seconds} s after a loss leaves no crater, nothing flying and nothing lying about`, nothing(left), said(left), CLEAR_FIX);
}

const BELL_FIX = 'see the bell in src/play/pick.js, BELL_BOX in src/things/board-place.js and the pointer handlers in src/main.js';

async function theBell(page, out) {
  await newBoard(page);
  await click(page, FIRST);
  const { mines } = truthOf(SEED);
  await click(page, mines[0]);
  await page.waitForTimeout(300);
  const [x, y] = await page.evaluate(() => window.__minefield.bell());
  await page.mouse.move(x, y);
  await frames(page, 3);
  const cursor = () => page.evaluate(() => document.querySelector('canvas').style.cursor);
  const over = await cursor();
  await page.mouse.move(x + 200, y + 120);
  await frames(page, 3);
  out.expect('the pointer is a hand over the bell and not beside it', over === 'pointer' && (await cursor()) === '', `"${over}" over it, "${await cursor()}" beside`, BELL_FIX);
  await newField(page, out, 'a click on the bell, after a lost game,', () => page.mouse.click(x, y), BELL_FIX);
}

const KEYS_FIX = 'compare event.code too, see isKey() in src/ui/keys.js';

// Sent by script, because the driver cannot type with another keyboard layout.
const typed = (page, code, key) => page.evaluate((init) => window.dispatchEvent(new KeyboardEvent('keydown', init)), { code, key, bubbles: true });

async function otherLayout(page, out) {
  await newBoard(page);
  await click(page, FIRST);
  await newField(page, out, 'R on a Russian keyboard', () => typed(page, 'KeyR', 'к'), KEYS_FIX);
  const on = () => page.evaluate(() => window.__minefield.sound().on);
  const before = await on();
  await typed(page, 'KeyM', 'მ');
  const after = await on();
  await typed(page, 'KeyM', 'მ');
  out.expect('M on a Georgian keyboard switches the sound off and on again', after !== before && (await on()) === before, `${before}, ${after}, ${await on()}`, KEYS_FIX);
}

async function licence(page, out) {
  const top = await page.evaluate(async () => (await (await fetch(location.pathname)).text()).slice(0, 3000));
  out.expect('the built page carries the licence of three.js', top.includes('three.js authors') && top.includes('Permission is hereby granted'), '', 'see onePage in vite.config.js, which puts node_modules/three/LICENSE behind the charset');
}

export async function pageRules(page, out) {
  await licence(page, out);
  await otherLayout(page, out);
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

  await afterABlast(page, out, 0.7);
  await afterABlast(page, out, 3);

  await theBell(page, out);

  await page.evaluate(() => window.__minefield.hand(true));
  await loading(page, out);
  await lockedFrame(page, out);
}
