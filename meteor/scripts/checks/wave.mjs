import { frontAt } from '../../src/blast/blast.js';
import { HIT_AT, HIT_POINT } from '../../src/event/script.js';
import { report } from './report.mjs';

// Seconds after the hit, while the rim is still inside view 5 and has not reached its camera and shaken it.
const AFTER = [8, 12, 18].map((steps) => steps / 60);
const BIN = 4;
// Nearer than this the dust of the hit, whose march is jittered anew for each of the two pictures, would answer.
const CLEAR = 80;
// Only where the rim stands free in the air, because lower down the line on the ground answers too.
const FREE = 30;
const SEEN = 3;
const NEAR = 0.08;

export async function wave(page) {
  const found = await page.evaluate(async ([hit, times, bin, free, clearOf]) => {
    const t = window.__meteor;
    const grab = async (on) => {
      t.picture.shock.on = on;
      for (let i = 0; i < 24; i++) await t.byHand();
      const shot = new Image();
      shot.src = document.querySelector('canvas').toDataURL('image/png');
      await shot.decode();
      const made = Object.assign(document.createElement('canvas'), { width: shot.width, height: shot.height });
      const context = made.getContext('2d', { willReadFrequently: true });
      context.drawImage(shot, 0, 0);
      return context.getImageData(0, 0, shot.width, shot.height);
    };
    const peaks = [];
    for (const time of times) {
      t.pause();
      if (t.clock.stepped > time) t.restart();
      await t.runTo(time);
      t.view('above');
      const [off, on] = [await grab(false), await grab(true)];
      const e = t.camera.matrixWorld.elements;
      const tanY = Math.tan((t.camera.fov * Math.PI) / 360);
      const tanX = tanY * t.camera.aspect;
      const rel = hit.map((v, k) => v - t.camera.position.toArray()[k]);
      const bins = new Map();
      for (let y = 0; y < on.height; y += 2) {
        for (let x = 0; x < on.width; x += 2) {
          const u = ((x + 0.5) / on.width) * 2 - 1;
          const v = 1 - ((y + 0.5) / on.height) * 2;
          const ray = [0, 1, 2].map((k) => -e[8 + k] + e[k] * u * tanX + e[4 + k] * v * tanY);
          const long = Math.hypot(...ray);
          const along = (rel[0] * ray[0] + rel[1] * ray[1] + rel[2] * ray[2]) / long;
          if (t.camera.position.y + (ray[1] / long) * along < hit[1] + free) continue;
          const off2 = rel[0] ** 2 + rel[1] ** 2 + rel[2] ** 2 - along * along;
          const k = Math.floor(Math.sqrt(Math.max(0, off2)) / bin);
          const i = (y * on.width + x) * 4;
          const apart = Math.abs(on.data[i] - off.data[i]) + Math.abs(on.data[i + 1] - off.data[i + 1]) + Math.abs(on.data[i + 2] - off.data[i + 2]);
          const [sum, many] = bins.get(k) ?? [0, 0];
          bins.set(k, [sum + apart / 3, many + 1]);
        }
      }
      const [k, [sum, many]] = [...bins].filter(([at, [, n]]) => n > 200 && at * bin > clearOf).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1])[0];
      peaks.push([(k + 0.5) * bin, sum / many]);
    }
    return peaks;
  }, [HIT_POINT, AFTER.map((s) => HIT_AT + s), BIN, FREE, CLEAR]);

  const wanted = AFTER.map(frontAt);
  const there = found.every(([r, apart], k) => apart > SEEN && Math.abs(r / wanted[k] - 1) < NEAR);
  const outward = found.every(([r], k) => !k || r > found[k - 1][0]);
  report('wave-runs', there && outward, `the picture is bent most ${found.map(([r, apart]) => `${r.toFixed(0)} m (${apart.toFixed(1)} of 255)`).join(', ')} from the hit; the front stands at ${wanted.map((r) => r.toFixed(0)).join(', ')} m${there && outward ? '' : ': look at the shift and the lines in picture/shock.js'}`);
}
