import { VIEWS } from '../../src/camera/views.js';
import { surfaceAt } from '../../src/blast/crater.js';
import { GRID } from '../../src/cloud/street-map.js';
import { sinceOf } from '../../src/cloud/street-phase.js';
import { HIT_AT } from '../../src/event/script.js';
import { HIT } from '../../src/ground/height.js';
import { report } from './report.mjs';

const AFTER = 40;
const SAME_AT = 24;
const SLOW_PACE = 1 / 16;
const REACHED_AT = 33;
const DEEP_ENOUGH = 3;
// The fourth start of the first set of noise, because while the dust is young a jump shows most.
const TURN_AT = HIT_AT + sinceOf(4);
const JUMP = 1.6;

const streetState = async () => {
  const t = window.__meteor;
  await t.byHand();
  const { state, drift, steps } = await t.cloud.street.probe();
  return JSON.stringify([steps, Array.from(state), Array.from(drift)]);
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
    return { same: first === again, changed: first !== struck, height, dust: dust === dustAgain, slow: dustFull === dustSlow, flowed: JSON.parse(dust)[1].some((v) => v > 1) };
  }, [HIT.x, HIT.z, AFTER, SAME_AT, SLOW_PACE]);
  report('strike-restart', seen.same && seen.changed, `after a restart from ${AFTER} s the town's buffers are ${seen.same ? 'those' : 'NOT those'} of the first start, and the strike had ${seen.changed ? 'changed them' : 'changed NOTHING: the compare proves nothing'}`);
  const floor = surfaceAt(HIT.x, HIT.z, AFTER - HIT_AT);
  report('crater-floor', seen.height > floor + 0.3 && seen.height < floor + 0.5, `a camera put 40 m under the hit stands at ${seen.height.toFixed(2)} m, over the crater's floor at ${floor.toFixed(2)} m`);
  report('dust-restart', seen.dust && seen.flowed, `after a restart from ${AFTER} s the dust in the streets at ${SAME_AT} s is ${seen.dust ? 'bit for bit' : 'NOT'} that of the first run${seen.flowed ? '' : ', and there was NO dust: the compare proves nothing'}${seen.dust ? '' : ': clear every buffer in src/cloud/street.js on restart'}`);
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

export async function strike(page) {
  await town(page);
  await reach(page);
  await steady(page);
}
