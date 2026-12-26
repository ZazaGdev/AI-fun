import { playByHand, rightButton } from './hand.mjs';
import { middleOfScreen, stateOf } from './shared.mjs';

export async function frame({ open, size }, out) {
  const locked = await open('/?check');
  await playByHand(locked, 'frame', size, out, false);
  const origin = await locked.frames()[1].evaluate(() => window.origin);
  out.expect('the frame is locked (no origin of its own)', origin === 'null', origin, 'the sandbox in scripts/serve-frame.mjs');
  await locked.context().close();

  const page = await open('/?check&lock');
  await page.waitForTimeout(1200);
  await page.mouse.click(...middleOfScreen(size));
  await page.waitForTimeout(600);
  const state = await stateOf(page.frames()[1]);
  if (state.locked) await rightButton(page, page.frames()[1], size, out, 'frame with the mouse lock');
  else out.notRun('frame with the mouse lock: the right button', 'this headless browser refused the lock');
}
