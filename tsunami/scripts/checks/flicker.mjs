import { withPage } from '../chrome.mjs';
import { clean, percent, report } from './report.mjs';

// `most` lies about twice over what is drawn now (1.0, 0.4 and 2.5 %), because foam that tears also changes, and well under
// the 5.8, 3.7 and 9.4 % of the drawing that was seen to flicker.
const CAMERAS = {
  above: { at: 38.2, view: { from: [-25, 34, -62], to: [-92, 0, -2], fov: 50 }, crop: [200, 200, 1500, 700], most: 0.02 },
  beach: { at: 39.4, view: { from: [50, 4.4, 4], to: [-40, 1.4, 26], fov: 58 }, crop: [200, 380, 1500, 260], most: 0.012 },
  street: { at: 40.6, view: { from: [84, 7.2, 1.5], to: [-60, 2, 4], fov: 26 }, crop: [200, 360, 1500, 330], most: 0.045 },
};
const PICTURES = 24;
const LEAST_METRES = 40;
const HELP = 'if more, look at what is fixed to the water and not to the front: wallOf and paceOf in src/water/shape.js, soften in src/water/drawn.js, the normals and the drift in src/water/surface.js, SPLIT in src/water/patches.js';

/**
 * The wall of the wave is unrolled along its own motion and each of its points is followed through the
 * pictures, because at a fixed place of the screen foam that really moves past looks like flicker.
 */
async function watch([{ at, view, crop: [left, top, wide, high] }, pictures]) {
  const [ROWS, PER_METRE, JUMP, STRAIGHT] = [48, 4, 14, 1.2];
  const t = window.__tsunami;
  t.pause();
  await t.byHand();
  if (t.time > at - 0.5) t.restart();
  t.spray.visible = false;
  await t.runTo(at - 0.5);
  t.view(view);
  for (let k = 0; k < 30; k++) await t.byHand(1, 1);

  const small = document.createElement('canvas');
  Object.assign(small, { width: wide, height: high });
  const pen = small.getContext('2d', { willReadFrequently: true });
  const greyOf = () => {
    pen.drawImage(document.querySelector('canvas'), left, top, wide, high, 0, 0, wide, high);
    const { data } = pen.getImageData(0, 0, wide, high);
    return Uint8Array.from({ length: wide * high }, (_, i) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
  };
  const Point = t.camera.position.constructor;
  const { nx, dx, x0, z0 } = t.grid;
  const frontOf = async () => {
    const water = new Float32Array(await t.renderer.getArrayBufferAsync(t.sim.solver.attributes.state));
    const list = [];
    for (let z = -170; z < 170; z++) {
      const row = Math.floor((z - z0) / dx) * nx;
      const level = (x) => { const q = (row + Math.floor((x - x0) / dx)) * 4; return water[q] + water[q + 3]; };
      let [drop, where] = [0, 0];
      for (let x = -190; x < 40; x += dx) { const now = level(x - 1.5) - level(x + 1.5); if (now > drop) [drop, where] = [now, x]; }
      let [crest, foot] = [-Infinity, Infinity];
      for (let x = where - 6; x <= where; x += dx) crest = Math.max(crest, level(x));
      for (let x = where; x <= where + 5; x += dx) foot = Math.min(foot, level(x));
      const put = (x, y) => { const p = new Point(x, y, z).project(t.camera); return p.z < 0 || p.z > 1 ? [NaN, NaN] : [(p.x + 1) * 960 - left, (1 - p.y) * 540 - top]; };
      list.push({ where, ends: crest - foot > 1.5 ? [...put(where - 1, crest + 0.3), ...put(where + 2.5, foot + 0.1)] : [NaN, NaN, NaN, NaN] });
    }
    return list;
  };
  const greys = [];
  const fronts = [];
  for (let k = 0; k < pictures; k++) {
    await t.byHand(1);
    greys.push(greyOf());
    fronts.push(await frontOf());
  }
  t.spray.visible = true;

  // A straight line through the places over time, because the front is found in whole cells and would jump by one.
  const middle = (pictures - 1) / 2;
  const square = fronts.reduce((sum, _, k) => sum + (k - middle) ** 2, 0);
  const lineThrough = (values) => {
    const mean = values.reduce((a, b) => a + b, 0) / pictures;
    const slope = values.reduce((sum, v, k) => sum + v * (k - middle), 0) / square;
    return (k) => mean + slope * (k - middle);
  };
  const paths = fronts[0].map((_, j) => {
    const places = fronts.map((front) => front[j].where);
    const line = lineThrough(places);
    if (places.some((v, k) => Math.abs(v - line(k)) > STRAIGHT)) return null;
    const ends = [0, 1, 2, 3].map((c) => lineThrough(fronts.map((front) => front[j].ends[c])));
    return ends.some((end) => Number.isNaN(end(0))) ? null : ends;
  });

  let [points, flips, columns] = [0, 0, 0];
  for (let m = 0; m < (paths.length - 1) * PER_METRE; m++) {
    const j = Math.floor(m / PER_METRE);
    const [here, next] = [paths[j], paths[j + 1]];
    if (!here || !next) continue;
    const share = (m % PER_METRE) / PER_METRE;
    let seen = false;
    for (let r = 0; r < ROWS; r++) {
      const down = 0.02 + (0.96 * r) / (ROWS - 1);
      const values = greys.map((grey, k) => {
        const [ax, ay, bx, by] = here.map((end, c) => end(k) * (1 - share) + next[c](k) * share);
        const [x, y] = [ax + (bx - ax) * down, ay + (by - ay) * down];
        if (!(x > 1 && y > 1 && x < wide - 2 && y < high - 2)) return NaN;
        const [i, l] = [Math.floor(x), Math.floor(y)];
        const [a, b] = [x - i, y - l];
        const q = l * wide + i;
        return (grey[q] * (1 - a) + grey[q + 1] * a) * (1 - b) + (grey[q + wide] * (1 - a) + grey[q + wide + 1] * a) * b;
      });
      for (let k = 1; k < pictures - 1; k++) {
        const [up, back] = [values[k] - values[k - 1], values[k] - values[k + 1]];
        if (Number.isNaN(up + back)) continue;
        seen = true;
        points++;
        if (Math.min(up, back) > JUMP || Math.max(up, back) < -JUMP) flips++;
      }
    }
    if (seen) columns++;
  }
  return { share: flips / points, metres: columns / PER_METRE };
}

export async function checkFlicker() {
  const problems = await withPage(async (page) => {
    for (const [name, camera] of Object.entries(CAMERAS)) {
      const { share, metres } = await page.evaluate(watch, [camera, PICTURES]);
      if (metres < LEAST_METRES) {
        report(`wave does not flicker from ${name}`, false, `only ${metres.toFixed(0)} m of the wave were in the picture, ${LEAST_METRES} m needed: the wave comes at another time now, so change "at" for ${name} in scripts/checks/flicker.mjs`);
        continue;
      }
      report(`wave does not flicker from ${name}`, share <= camera.most, `${percent(share)} of the points on its wall turn light and dark again within three pictures, along ${metres.toFixed(0)} m (${percent(camera.most)} allowed; ${HELP})`);
    }
  }, { ready: () => window.__tsunami?.ready });
  clean('console while watching the wave', problems);
}
