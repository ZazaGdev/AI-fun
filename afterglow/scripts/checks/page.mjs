import { fileURLToPath, pathToFileURL } from 'node:url';
import { lookingAt } from '../moments.mjs';
import { GAME } from '../serve-frame.mjs';
import { playByHand } from './hand.mjs';
import { middleOfScreen, stateOf } from './shared.mjs';

const BUILT = pathToFileURL(fileURLToPath(new URL('../../dist/index.html', import.meta.url))).href;

async function fromDisk({ open, size }, out) {
  const page = await open(`${BUILT}#check`);
  await page.waitForTimeout(900);
  await page.mouse.click(...middleOfScreen(size));
  await page.waitForTimeout(600);
  const state = await stateOf(page);
  out.expect('opened from the disk, a click begins and takes the mouse lock', state.mode === 'playing' && state.locked, `${state.mode}, ${state.locked ? 'locked' : 'not locked'}`, 'a file has no origin either, but it is no sandboxed frame: see sandboxed in src/main.js');
  await page.context().close();
}

async function changedPoints(page, before, after) {
  return page.evaluate(async (both) => {
    const [one, two] = await Promise.all(both.map(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
      canvas.drawImage(image, 0, 0);
      return canvas.getImageData(0, 0, image.width, image.height).data;
    }));
    let count = 0;
    for (let i = 0; i < one.length; i += 4) if ([0, 1, 2].some((k) => Math.abs(one[i + k] - two[i + k]) > 6)) count++;
    return count / (one.length / 4);
  }, [before.toString('base64'), after.toString('base64')]);
}

async function cardLost({ open }, out) {
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(900);
  // Along the lift and the columns, where much of the picture is glass and metal.
  const camera = lookingAt([2.2, 1.62, 3], [6, 1.6, 0]);
  const picture = async () => {
    await page.evaluate((view) => window.__afterglow.moment([], 0, view), { camera, mode: 'none', armed: false });
    await page.waitForTimeout(150);
    return page.screenshot();
  };
  const before = await picture();
  await page.evaluate(() => window.__afterglow.loseCard());
  await page.waitForTimeout(300);
  const share = await changedPoints(page, before, await picture());
  out.expect('after the card was lost and came back the picture is as before', share < 0.002, `${(share * 100).toFixed(2)} % of the points differ`, 'what was drawn once into a texture, the sky for mirrors, must be made again on webglcontextrestored: src/picture/picture.js');
  await page.context().close();
}

export async function page(browser, out) {
  await playByHand(await browser.open(`${GAME}#check`), 'page', browser.size, out, null);
  await fromDisk(browser, out);
  await cardLost(browser, out);
}
