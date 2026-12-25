import { VIEWS } from '../../src/camera/rise.js';
import { cardLoad, withPage } from '../chrome.mjs';
import { clean, report } from './report.mjs';

const EVENT = 210;
const SLOWER = 1.05;
const RATE = 60;
const HELP = '. The clock was refused steps or had to drop some: run it again on an idle card, then look at --speed for that stretch and make its steps cheaper (HELD in src/water/spray.js, bodies in src/damage/bodies.js), or let the clock wait less for the readback (src/water/copies.js)';

export async function checkPace(views) {
  for (const view of views) await playAll(view);
}

async function playAll(view) {
  console.log(`graphics card before the run: ${cardLoad()}`);
  const problems = await withPage(async (page) => {
    const hears = () => page.evaluate(() => { const { state, context, mixer } = window.__tsunami.sound; return { state, context: context?.state ?? 'none', mixer: Boolean(mixer), at: context?.currentTime ?? 0 }; });
    // Not pressed when it plays already, because what Playwright runs in the page counts as a press for Chrome, and M would end it.
    if ((await hears()).state === 'waiting') await page.keyboard.press('KeyM');
    await page.waitForFunction(() => window.__tsunami.sound.mixer && window.__tsunami.sound.context.state === 'running', null, { timeout: 10000 }).catch(() => {});
    const before = await hears();
    if (before.context !== 'running') {
      report(`the sound played all the time at ${view}`, false, `it did not begin, state "${before.state}", ${before.context}: look at gesture and begin in src/sound/sound.js. The event was not played, because without sound its time would say nothing`);
      return;
    }
    const { took, frames, stretches, roar, voices } = await page.evaluate(async ([spot, end, rate]) => {
      const t = window.__tsunami;
      // Headless Chrome follows the fastest screen of the PC, so its pictures are thinned out to what most viewers have.
      const next = window.requestAnimationFrame.bind(window);
      let waiting = [];
      let due = performance.now();
      const pump = (now) => {
        next(pump);
        if (now < due - 1) return;
        due = Math.max(due + 1000 / rate, now);
        const calls = waiting;
        waiting = [];
        for (const call of calls) call(now);
      };
      next(pump);
      window.requestAnimationFrame = (call) => waiting.push(call);
      t.view(spot);
      t.restart();
      t.play();
      const began = performance.now();
      const stretches = [];
      let from = began;
      let [frames, roar, voices] = [0, 0, 0];
      while (t.time < end) {
        await new Promise((done) => window.requestAnimationFrame(done));
        frames++;
        roar = Math.max(roar, t.sound.mixer.levels.roar.gain);
        voices = Math.max(voices, t.sound.mixer.voices);
        const now = performance.now();
        if (t.time >= (stretches.length + 1) * 10) {
          stretches.push((now - from) / 1000);
          from = now;
        }
      }
      return { took: (performance.now() - began) / 1000, frames, stretches, roar, voices };
    }, [VIEWS[view], EVENT, RATE]);
    const after = await hears();
    const played = after.at - before.at;
    report(`the sound played all the time at ${view}`, after.mixer && after.context === 'running' && played > took * 0.98, `${played.toFixed(1)} s of sound in ${took.toFixed(1)} s, state "${after.state}", ${after.context}`);
    report(`the sound was the full mix at ${view}`, roar > 0.4 && voices > 3, `roar at most ${roar.toFixed(2)} (over 0.4 wanted), ${voices} single sounds at once (over 3 wanted)`);
    const slowest = Math.max(...stretches);
    const right = took <= EVENT * SLOWER;
    report(`real time at ${view}`, right, `${EVENT} s of the event took ${took.toFixed(1)} s at ${(frames / took).toFixed(0)} pictures a second, the slowest 10 s took ${slowest.toFixed(2)} s from ${stretches.indexOf(slowest) * 10} s on${right ? '' : HELP}`);
  }, { ready: () => window.__tsunami?.ready });
  clean(`console in real time at ${view}`, problems);
}
