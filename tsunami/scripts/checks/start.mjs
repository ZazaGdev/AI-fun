import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { withPage } from '../chrome.mjs';
import { clean, report } from './report.mjs';

const ready = () => window.__tsunami?.ready;
const look = (page) => page.evaluate(async () => {
  const t = window.__tsunami;
  const { bodies, pieces } = { bodies: t.damage.bodies.dump(), pieces: t.city.pieces.dump() };
  const sum = (data) => new Uint8Array(data).reduce((a, v) => (a * 31 + v) >>> 0, 7);
  return { time: t.time, paused: t.stats().paused, at: t.camera.position.toArray(), turn: t.camera.quaternion.toArray(), still: [t.time, sum(bodies), sum(pieces)].join(), bar: !document.getElementById('bar').hidden, size: t.stats().size, scale: t.stats().scale, loaded: t.loaded };
});
const far = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));

export async function checkStart(folder) {
  if (folder) mkdirSync(folder, { recursive: true });
  const still = async (page, name) => { if (folder) await page.screenshot({ path: join(folder, `${name}.png`) }); };
  const problems = await withPage(async (page) => {
    const begin = await look(page);
    const from = Date.now();
    await page.waitForTimeout(10000);
    const running = await look(page);
    const real = (Date.now() - from) / 1000;
    report('starts by itself', begin.time < 3 && !running.paused && Math.abs(running.time - begin.time - real) < 0.6, `ready after ${(begin.loaded / 1000).toFixed(1)} s, then ${(running.time - begin.time).toFixed(1)} s of the event in ${real.toFixed(1)} s, no key pressed`);
    await page.waitForTimeout(Math.max(0, (57 - running.time) * 1000));
    await still(page, 'start-beach');
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(3000);
    await still(page, 'start-street');
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    const halted = await look(page);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(800);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(600);
    const flown = await look(page);
    await page.mouse.move(900, 500);
    await page.mouse.down();
    await page.mouse.move(1200, 560, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    const turned = await look(page);
    report('pause holds everything but the camera', halted.paused && halted.time > 55 && turned.still === halted.still, `paused at ${halted.time.toFixed(2)} s, clock, bodies and pieces ${turned.still === halted.still ? 'stand still' : 'moved on'}`);
    report('camera flies while paused', far(halted.at, flown.at) > 3 && far(flown.turn, turned.turn) > 0.1, `W moved it ${far(halted.at, flown.at).toFixed(1)} m, dragging the mouse turned it by ${far(flown.turn, turned.turn).toFixed(2)}`);
    await still(page, 'start-paused');
    await page.keyboard.press('Space');
    await page.waitForTimeout(2000);
    const on = await look(page);
    report('Space goes on', !on.paused && on.time > halted.time + 1.5, `${halted.time.toFixed(2)} s to ${on.time.toFixed(2)} s`);
    const spots = [];
    for (const key of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(250);
      spots.push((await look(page)).at);
    }
    const nearest = Math.min(...spots.flatMap((a, i) => spots.slice(i + 1).map((b) => far(a, b))));
    report('keys 1 to 5 change the view', nearest > 5, `five places, the closest two ${nearest.toFixed(0)} m apart`);
    await page.keyboard.press('KeyH');
    const hidden = await look(page);
    await page.keyboard.press('KeyH');
    report('H hides the bar', !hidden.bar && (await look(page)).bar, 'gone after the first press, back after the second');
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(500);
    const again = await look(page);
    report('R starts again', again.time < 2 && !again.paused, `the clock is at ${again.time.toFixed(2)} s and runs`);
  }, { ready });
  clean('console from the start on', problems);

  const large = await withPage(async (page) => {
    await page.evaluate(() => window.__tsunami.runTo(52));
    await page.keyboard.press('Digit2');
    await page.keyboard.press('Space');
    const from = await look(page);
    const count = await page.evaluate(async () => {
      let n = 0;
      const began = performance.now();
      while (performance.now() - began < 12000) { await new Promise((done) => requestAnimationFrame(done)); n++; }
      return n / 12;
    });
    const to = await look(page);
    await still(page, 'start-2560');
    report('large window', to.size[0] === 2560 && to.size[1] === 1440 && to.scale === 1 && count > 55 && to.time - from.time > 11.4, `${to.size.join(' x ')}, ${count.toFixed(0)} pictures a second in the flood, ${(to.time - from.time).toFixed(1)} s of the event in 12 s, picture scale ${to.scale}`);
  }, { ready, size: { width: 2560, height: 1440 } });
  clean('console in a large window', large);
}
