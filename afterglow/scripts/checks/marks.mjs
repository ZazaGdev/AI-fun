import { GAME } from '../serve-frame.mjs';
import { middleOfScreen } from './shared.mjs';

const EDGE = 70;
const FIX = 'see warningsOf in src/picture/warnings.js, wedges() in src/picture/finish.js and the warn flag in src/main.js';

async function orangeAt(page, clip) {
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
    canvas.drawImage(image, 0, 0);
    const { data: pixels } = canvas.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 215 && pixels[i + 1] < 140 && pixels[i + 2] < 90) count++;
    return count;
  }, png);
}

export async function marks({ open, size }, out) {
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(900);
  await page.mouse.click(...middleOfScreen(size));
  await page.evaluate(() => window.__afterglow.calm());
  await page.waitForTimeout(300);
  const strip = (x) => ({ x, y: size.height / 2 - 70, width: EDGE, height: 140 });
  const sides = [strip(0), strip(size.width - EDGE)];
  const before = [await orangeAt(page, sides[0]), await orangeAt(page, sides[1])];
  // From the left along the south side, where nothing stands between it and the player at the start.
  await page.evaluate(() => {
    const { x, z } = window.__afterglow.state().player;
    window.__afterglow.shootFrom([x - 4, 1.2, z]);
  });
  await page.waitForTimeout(300);
  const after = [await orangeAt(page, sides[0]), await orangeAt(page, sides[1])];
  out.expect('a bullet from the left, out of the picture, is marked at the left edge and not at the right', before[0] === 0 && after[0] > 200 && after[1] === before[1], `orange points left ${before[0]} then ${after[0]}, right ${before[1]} then ${after[1]}`, FIX);
}
