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
    const { took, frames, missed, stretches } = await page.evaluate(async ([name, end, rate]) => {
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
      t.view(name);
      t.restart();
      t.play();
      const began = performance.now();
      const stretches = [];
      let from = began;
      let last = began;
      let [frames, missed] = [0, 0];
      while (t.time < end) {
        await new Promise((done) => window.requestAnimationFrame(done));
        frames++;
        const now = performance.now();
        if (now - last > 2000 / rate) missed++;
        last = now;
        if (t.time >= (stretches.length + 1) * 10) {
          stretches.push((now - from) / 1000);
          from = now;
        }
      }
      return { took: (performance.now() - began) / 1000, frames, missed, stretches };
    }, [view, EVENT, RATE]);
    const slowest = Math.max(...stretches);
    const right = took <= EVENT * SLOWER;
    report(`real time at ${view}`, right, `${EVENT} s of the event took ${took.toFixed(1)} s at ${(frames / took).toFixed(0)} pictures a second, ${missed} of ${frames} came a whole picture late, the slowest 10 s took ${slowest.toFixed(2)} s from ${stretches.indexOf(slowest) * 10} s on${right ? '' : HELP}`);
  }, { ready: () => window.__tsunami?.ready });
  clean(`console in real time at ${view}`, problems);
}
