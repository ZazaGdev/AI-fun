import { VIEWS } from '../../src/camera/rise.js';
import { cardLoad, withPage } from '../chrome.mjs';
import { clean, report } from './report.mjs';

export async function checkSpeed(views) {
  console.log(`graphics card before the run: ${cardLoad()}`);
  for (const view of views) {
    const problems = await withPage(async (page) => {
      const spent = await page.evaluate(async (spot) => {
        const t = window.__tsunami;
        // By its place and not by its name, so that the camera stays in the flood, which costs more than the view from above.
        t.view(spot);
        t.restart();
        t.play();
        const frames = [];
        const began = performance.now();
        let last = began;
        let time = t.time;
        while (t.time < 210) {
          await new Promise((done) => requestAnimationFrame(done));
          const now = performance.now();
          frames.push([t.time, now - last, t.time > time]);
          time = t.time;
          last = now;
        }
        return { frames: frames.slice(20), scale: t.stats().scale, took: (last - began) / 1000 };
      }, VIEWS[view]);
      const { frames } = spent;
      const sorted = (list) => list.map(([, ms]) => ms).sort((a, b) => a - b);
      const all = sorted(frames);
      const stepped = sorted(frames.filter(([, , moved]) => moved));
      const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
      const late = all[Math.floor(all.length * 0.99)];
      const part = (from, to) => (1000 / mean(sorted(frames.filter(([time]) => time >= from && time < to)))).toFixed(0);
      const worst = [...frames].sort((a, b) => b[1] - a[1]).slice(0, 5);
      report(`speed at ${view}`, 1000 / mean(all) >= 60 && late < 22 && spent.scale === 1, `${(1000 / mean(all)).toFixed(1)} a second on average (calm ${part(0, 20)}, wave ${part(30, 50)}, flood ${part(50, 100)}, drain ${part(100, 210)}), 99 % under ${late.toFixed(1)} ms, picture scale ${spent.scale}`);
      console.log(`  pictures that hold a step of the water, the bodies and the damage: ${mean(stepped).toFixed(1)} ms on average, 99 % under ${stepped[Math.floor(stepped.length * 0.99)].toFixed(1)} ms`);
      console.log(`  longest: ${worst.map(([time, ms]) => `${ms.toFixed(0)} ms at ${time.toFixed(1)} s`).join(', ')}; ${all.filter((ms) => ms > 33).length} of ${all.length} over 33 ms`);
      console.log(`  210 s of the event took ${spent.took.toFixed(1)} s of real time`);
    }, { ready: () => window.__tsunami?.ready, flags: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
    clean(`console at ${view}`, problems);
  }
  console.log(`graphics card after the run: ${cardLoad()}`);
}
