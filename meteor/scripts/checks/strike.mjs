import { VIEWS } from '../../src/camera/views.js';
import { surfaceAt } from '../../src/blast/crater.js';
import { farHouses } from '../../src/city/far.js';
import { createLayout } from '../../src/city/layout.js';
import { GRID, boxesOf, openShares } from '../../src/cloud/street-map.js';
import { sinceOf } from '../../src/cloud/street-phase.js';
import { HIT_AT } from '../../src/event/script.js';
import { HIT, WALL_X } from '../../src/ground/height.js';
import { report } from './report.mjs';

const AFTER = HIT_AT + 19;
const SAME_AT = HIT_AT + 3;
const SLOW_PACE = 1 / 16;
const REACHED_AT = HIT_AT + 12;
const DEEP_ENOUGH = 3;
// The fourth start of the first set of noise, because while the dust is young a jump shows most.
const TURN_AT = HIT_AT + sinceOf(4);
const JUMP = 1.6;
const LAID_AT = [19, 59, 109, 179].map((since) => HIT_AT + since);
// Distance from the hit, cover asked there, and how far off it may be. Wide, because the flow itself decides part of it.
const COVER = [[60, 0.8, 0.15], [150, 0.5, 0.15], [230, 0.2, 0.1]];
const RING = 3;
const OPEN = 0.9;

const streetState = async () => {
  const t = window.__meteor;
  await t.byHand();
  const { state, drift, laid, raw, steps } = await t.cloud.street.probe();
  return JSON.stringify([steps, Array.from(state), Array.from(drift), Array.from(laid), Array.from(raw)]);
};

async function town(page) {
  // Loaded anew, because the run to compare with must be the first one of this page.
  await page.reload();
  await page.waitForFunction(() => window.__meteor?.ready);
  await page.evaluate(`window.__street = ${streetState}`);
  const seen = await page.evaluate(async ([x, z, after, same, pace]) => {
    const t = window.__meteor;
    const pieces = async () => {
      await t.byHand();
      const { pieces: all, bends } = await t.buffers();
      return JSON.stringify([Array.from(new Float32Array(all)), Array.from(new Float32Array(bends))]);
    };
    t.pause();
    t.restart();
    const first = await pieces();
    await t.runTo(same);
    const dust = await window.__street();
    await t.runTo(after);
    const struck = await pieces();
    t.view({ from: [x, -40, z], to: [x + 10, -6, z], fov: 60 });
    await t.byHand();
    const height = t.camera.position.y;
    t.restart();
    const again = await pieces();
    const { laid, raw } = await t.cloud.street.probe();
    const left = [...laid, ...raw].filter((v) => v !== 0).length;
    await t.runTo(same);
    const dustAgain = await window.__street();
    // Both ticked, because ticks end a sixtieth later than runTo does.
    const ticked = async (by) => {
      t.restart();
      await t.byHand();
      t.clock.play();
      t.pace(by);
      while (t.clock.time < same - 1e-6) t.clock.tick(1 / 60);
      t.pause();
      t.pace(1);
      return window.__street();
    };
    const [dustFull, dustSlow] = [await ticked(1), await ticked(pace)];
    return { same: first === again, changed: first !== struck, height, left, dust: dust === dustAgain, slow: dustFull === dustSlow, flowed: JSON.parse(dust)[1].some((v) => v > 1), settled: JSON.parse(dust)[4].some((v) => v > 0) };
  }, [HIT.x, HIT.z, AFTER, SAME_AT, SLOW_PACE]);
  report('strike-restart', seen.same && seen.changed, `after a restart from ${AFTER} s the town's buffers are ${seen.same ? 'those' : 'NOT those'} of the first start, and the strike had ${seen.changed ? 'changed them' : 'changed NOTHING: the compare proves nothing'}`);
  const floor = surfaceAt(HIT.x, HIT.z, AFTER - HIT_AT);
  report('crater-floor', seen.height > floor + 0.3 && seen.height < floor + 0.5, `a camera put 40 m under the hit stands at ${seen.height.toFixed(2)} m, over the crater's floor at ${floor.toFixed(2)} m`);
  const compared = seen.flowed && seen.settled;
  report('dust-restart', seen.dust && compared, `after a restart from ${AFTER} s the dust in the streets and what has settled of it at ${SAME_AT} s are ${seen.dust ? 'bit for bit' : 'NOT'} those of the first run${compared ? '' : ', and there was NO dust: the compare proves nothing'}${seen.dust ? '' : ': clear every buffer in src/cloud/street.js on restart'}`);
  report('dust-cleared', !seen.left && seen.settled, `${seen.left} cells still hold settled dust after a restart from ${AFTER} s${seen.left ? ': clear fallen and cover in src/cloud/street.js, the second by running lay in empty' : ''}`);
  report('dust-pace', seen.slow, `the dust in the streets at ${SAME_AT} s is ${seen.slow ? 'the same' : 'NOT the same'} at pace 1/16${seen.slow ? '' : ': step src/cloud/street.js by its own steps and never by the length of a picture'}`);
}

async function reach(page) {
  const [x, , z] = VIEWS.street.from;
  const found = await page.evaluate(async ([goal, px, pz, grid]) => {
    const t = window.__meteor;
    t.pause();
    await t.runTo(goal);
    const { state, drift } = await t.cloud.street.probe();
    // Halved, because the probe holds only every second cell each way.
    const wide = grid.cells / 2;
    const at = Math.floor((pz - grid.z0) / (grid.cell * 2)) * wide + Math.floor((px - grid.x0) / (grid.cell * 2));
    return { deep: state[at * 4], broken: [...state, ...drift].filter((v) => !Number.isFinite(v)).length };
  }, [REACHED_AT, x, z, GRID]);
  report('dust-reach', found.deep > DEEP_ENOUGH && !found.broken, `at ${REACHED_AT} s the layer in the street of view 2 is ${found.deep.toFixed(1)} m thick (over ${DEEP_ENOUGH} m) and holds ${found.broken} broken values`);
}

async function steady(page) {
  const { from, to, fov } = VIEWS.street;
  const apart = await page.evaluate(async ([turn, where]) => {
    const t = window.__meteor;
    // Whole sixtieths, because runTo never arrives at any other time.
    const start = Math.round((turn - 0.3) * 60) / 60;
    t.pause();
    if (t.clock.stepped > start) t.restart();
    await t.runTo(start);
    t.view(where);
    for (let i = 0; i < 24; i++) await t.byHand();
    const small = Object.assign(document.createElement('canvas'), { width: 480, height: 270 });
    const context = small.getContext('2d', { willReadFrequently: true });
    const read = async () => {
      const picture = new Image();
      picture.src = document.querySelector('canvas').toDataURL('image/png');
      await picture.decode();
      context.drawImage(picture, 0, 0, small.width, small.height);
      return context.getImageData(0, 0, small.width, small.height).data;
    };
    const found = [];
    let last = null;
    for (let k = 0; k < 18; k++) {
      for (let i = 0; i < 2; i++) await t.byHand(1);
      const now = await read();
      if (last) found.push(now.reduce((sum, v, j) => sum + Math.abs(v - last[j]), 0) / now.length);
      last = now;
    }
    return found;
  }, [TURN_AT, { from, to, fov }]);
  const usual = [...apart].sort((a, b) => a - b)[Math.floor(apart.length / 2)];
  const most = Math.max(...apart);
  report('dust-steady', usual > 0 && most < usual * JUMP, `round ${TURN_AT.toFixed(2)} s, where a set of the noise starts again, pictures 1/30 s apart differ by ${usual.toFixed(2)} of 255 as a rule and ${most.toFixed(2)} at most (under ${JUMP} times the rule)${most < usual * JUMP ? '' : ': carry every noise of src/cloud/street-march.js by both sets, as carriedAt does'}`);
}

async function settled(page) {
  const { fell, laid } = await page.evaluate(async (times) => {
    const t = window.__meteor;
    t.pause();
    t.restart();
    let last = null;
    let fell = 0;
    for (const at of times) {
      await t.runTo(at);
      const now = await t.cloud.street.probe();
      if (last) for (const key of ['laid', 'raw']) fell += now[key].filter((v, k) => v < last[key][k] - 1e-5).length;
      last = now;
    }
    return { fell, laid: Array.from(last.laid) };
  }, LAID_AT);
  const shares = openShares(boxesOf(createLayout(), farHouses()));
  const sums = COVER.map(() => [0, 0]);
  for (let k = 0; k < laid.length; k++) {
    const x = GRID.x0 + ((k % GRID.cells) + 0.5) * GRID.cell;
    const z = GRID.z0 + (Math.floor(k / GRID.cells) + 0.5) * GRID.cell;
    if (x < WALL_X || shares[k * 4 + 2] < OPEN) continue;
    const off = Math.hypot(x - HIT.x, z - HIT.z);
    COVER.forEach(([r], i) => {
      if (Math.abs(off - r) > RING) return;
      sums[i][0] += laid[k];
      sums[i][1]++;
    });
  }
  const found = sums.map(([sum, many]) => sum / many);
  const near = found.every((v, i) => Math.abs(v - COVER[i][1]) <= COVER[i][2]);
  report('dust-laid', near, `at ${LAID_AT.at(-1)} s the settled dust covers ${found.map((v, i) => `${v.toFixed(2)} at ${COVER[i][0]} m (${COVER[i][1]} +- ${COVER[i][2]})`).join(', ')}${near ? '' : ': set LAID and drizzleAt in src/cloud/street-map.js'}`);
  report('dust-stays', !fell, `${fell} times a cell held less settled dust than before, at ${LAID_AT.join(', ')} s${fell ? ': the lay pass of src/cloud/street.js must only ever add' : ''}`);
}

export async function strike(page) {
  await town(page);
  await reach(page);
  await steady(page);
  await settled(page);
}
