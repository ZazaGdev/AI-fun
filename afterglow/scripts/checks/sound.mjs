import { shortestWin } from '../fights.mjs';
import { GAME } from '../serve-frame.mjs';
import { noon } from './sound-noon.mjs';

export const RATE = 48000;
const MOST_TRUE_PEAK = 10 ** (-1 / 20);
const MORNING_UNDER = 30;
const SIDE = 2;
export const SYNTH = 'see SOUNDS in src/sound/synth.js';
export const LEVELS = 'change LOUD in src/sound/mixer.js';

const SECONDS_TO_40_DB_DOWN = {
  shot: [0.1, 0.4], theirShot: [0.1, 0.45], shatter: [0.08, 0.31], wood: [0.03, 0.15], china: [0.03, 0.17], glass: [0.02, 0.13],
  wall: [0.04, 0.26], throw: [0.2, 0.33], take: [0.05, 0.11], land: [0.25, 0.43], clank: [0.05, 0.17], pass: [0.12, 0.31],
  ready: [0.01, 0.06], doors: [0.6, 0.91], hit: [0.7, 1.41],
};
const BEDS = { roll: 4, brake: 3, morning: 12.5 };

export async function render(page, job) {
  const { data, ...told } = await page.evaluate((what) => window.__afterglow.render(what), job);
  const bytes = Buffer.from(data, 'base64');
  const both = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
  const side = (from) => Float32Array.from({ length: both.length / 2 }, (_, i) => both[i * 2 + from] / 32767);
  return { ...told, left: side(0), right: side(1) };
}

export const soundsOf = async (page) => {
  const made = {};
  for (const name of Object.keys(SECONDS_TO_40_DB_DOWN)) made[name] = await render(page, { kind: 'cues', cues: [[0, { name }]], seconds: SECONDS_TO_40_DB_DOWN[name][1] + 0.2 });
  for (const [name, seconds] of Object.entries(BEDS)) made[name] = await render(page, { kind: 'bed', name, seconds });
  return made;
};

export const peakOf = ({ left, right }) => [left, right].reduce((most, side) => side.reduce((m, value) => Math.max(m, Math.abs(value)), most), 0);

// The loudest twentieth of a second, which orders short sounds better than their highest single point.
export function loudOf({ left, right }, from = 0, to = left.length) {
  const window = RATE / 20;
  let most = 0;
  for (let start = from; start < to; start += window / 5) {
    let sum = 0;
    for (let i = start; i < start + window; i++) sum += (left[i] ?? 0) ** 2 + (right[i] ?? 0) ** 2;
    most = Math.max(most, Math.sqrt(sum / (2 * window)));
  }
  return most;
}

// Four points between every two samples by a windowed sinc, because a player's converter goes higher than the samples do.
const PHASES = [1, 2, 3].map((phase) => Array.from({ length: 32 }, (_, k) => {
  const x = k - 15 - phase / 4;
  return (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / 16.5));
}));

export function truePeakOf({ left, right }) {
  let most = peakOf({ left, right });
  for (const side of [left, right]) {
    for (let i = 15; i < side.length - 17; i++) {
      // Only near loud samples, or a long render takes seconds for nothing.
      if (Math.abs(side[i]) < most * 0.4 && Math.abs(side[i + 1]) < most * 0.4) continue;
      for (const taps of PHASES) {
        let sum = 0;
        for (let k = 0; k < 32; k++) sum += side[i - 15 + k] * taps[k];
        most = Math.max(most, Math.abs(sum));
      }
    }
  }
  return most;
}

export const lengthOf = (made) => {
  const least = peakOf(made) * 0.01;
  let last = 0;
  made.left.forEach((value, i) => { if (Math.abs(value) > least || Math.abs(made.right[i]) > least) last = i; });
  return last / RATE;
};

const brightness = ({ left }) => {
  let steps = 0;
  let all = 0;
  for (let i = 1; i < left.length; i++) {
    steps += (left[i] - left[i - 1]) ** 2;
    all += left[i] ** 2;
  }
  return Math.sqrt(steps / all);
};

export const db = (value) => `${(20 * Math.log10(value || 1e-9)).toFixed(1)} dB`;

export function eachSound(made, out, lengths = SECONDS_TO_40_DB_DOWN) {
  const wrongLength = [];
  const clicking = [];
  for (const [name, [least, most]] of Object.entries(lengths)) {
    const one = made[name];
    const long = lengthOf(one);
    if (peakOf(one) < 0.01 || long < least || long > most) wrongLength.push(`${name} ${long.toFixed(2)} s, peak ${peakOf(one).toFixed(3)}`);
    const end = one.left.length - 1;
    const edge = Math.max(Math.abs(one.left[0]), Math.abs(one.right[0]), Math.abs(one.left[end]), Math.abs(one.right[end]));
    if (edge > 0.005) clicking.push(`${name} ${edge.toFixed(3)}`);
  }
  out.expect('every sound is heard and lasts as long as it should', !wrongLength.length, wrongLength.join(', '), SYNTH);
  out.expect('no sound begins or ends with a click', !clicking.length, clicking.join(', '), 'see the ramps in samplesOf in src/sound/synth.js');
}

function balance(made, out) {
  const others = [...Object.keys(SECONDS_TO_40_DB_DOWN), 'roll', 'brake'].filter((name) => name !== 'shot' && name !== 'hit');
  for (const [what, of] of [['highest point', peakOf], ['loudest twentieth of a second', loudOf]]) {
    const over = others.filter((name) => of(made[name]) >= of(made.shot));
    out.expect(`the own shot is louder than all but the hit on oneself, by its ${what}`, !over.length && of(made.hit) > of(made.shot), over.length ? `louder than the shot: ${over.join(', ')}` : `hit ${db(of(made.hit))}, shot ${db(of(made.shot))}`, LEVELS);
  }
  const under = [peakOf, loudOf].map((of) => 20 * Math.log10(of(made.shot) / of(made.morning)));
  out.expect(`the morning is heard and lies ${MORNING_UNDER} dB under the shot`, peakOf(made.morning) > 0.002 && Math.min(...under) >= MORNING_UNDER, `${under.map((each) => each.toFixed(0)).join(' and ')} dB under, peak ${peakOf(made.morning).toFixed(4)}`, LEVELS);
  out.note(`highest point, loudest twentieth: ${Object.entries(made).map(([name, one]) => `${name} ${db(peakOf(one))} ${db(loudOf(one))}`).join('; ')}`);
}

async function placing(page, out) {
  const of = (cue, pace) => render(page, { kind: 'cues', cues: [[0, cue]], seconds: 1.2, pace });
  const left = await of({ name: 'theirShot', pan: -0.8 });
  const right = await of({ name: 'theirShot', pan: 0.8 });
  const share = (one) => loudOf({ left: one.left, right: one.left }) / loudOf({ left: one.right, right: one.right });
  out.expect('a sound from the left is louder on the left, and from the right on the right', share(left) > SIDE && share(right) < 1 / SIDE, `left over right ${share(left).toFixed(1)} and ${share(right).toFixed(2)}`, 'see play() in src/sound/mixer.js');
  const near = await of({ name: 'theirShot', gain: 0.75, cut: 4500 });
  const far = await of({ name: 'theirShot', gain: 0.35, cut: 1500 });
  out.expect('their shot from further off is quieter and duller', loudOf(far) < loudOf(near) * 0.7 && brightness(far) < brightness(near) * 0.8, `loudness ${(loudOf(far) / loudOf(near)).toFixed(2)}, brightness ${(brightness(far) / brightness(near)).toFixed(2)} of the near one`, 'see the cut in chain() in src/sound/mixer.js');
  const full = await of({ name: 'shot' }, 1);
  const slow = await of({ name: 'shot' }, 0.03);
  out.expect('in slow time the shot is longer and deeper', lengthOf(slow) > lengthOf(full) * 1.7 && brightness(slow) < brightness(full) * 0.7, `${lengthOf(full).toFixed(2)} s and ${lengthOf(slow).toFixed(2)} s`, 'see pitchOf in src/sound/mixer.js');
}

async function together(page, out) {
  // Four at arm's length in the same instant, each with the whole of its clatter.
  const cues = [0, 1, 2, 3].flatMap((bot) => [
    [0, { name: 'shatter', gain: 0.85, pan: bot * 0.3 - 0.45, tune: 0.9 + bot * 0.1, after: bot * 0.011 }],
    ...Array.from({ length: 10 }, (_, i) => [0.3 + i * 0.05, { name: i % 2 ? 'china' : 'wood', gain: 0.85, tune: 0.85 + ((i * 7 + bot) % 10) * 0.04 }]),
  ]).sort((a, b) => a[0] - b[0]);
  const made = await render(page, { kind: 'cues', cues, seconds: 1.5 });
  out.expect('four bots shattering at once do not clip', truePeakOf(made) <= MOST_TRUE_PEAK && peakOf(made) > 0.2, `true peak ${db(truePeakOf(made))}`, LEVELS);
}

async function wholeFight(page, out) {
  const made = await render(page, { kind: 'fight', inputs: shortestWin().inputs });
  const { names, replayFrom } = made;
  const peak = truePeakOf(made);
  out.expect('a whole won fight and its replay stay at or under -1 dB of true peak', peak <= MOST_TRUE_PEAK, `true peak ${db(peak)}`, LEVELS);
  out.expect('at most 24 voices at once', made.most <= 24, `${made.most} voices`, 'see MOST_VOICES in src/sound/mixer.js');
  const knocks = (names.wood ?? 0) + (names.china ?? 0);
  out.expect('the fight is heard twice, as it was fought and as its replay: sixteen shatters and their clatter', made.ended === 'after' && names.shatter === 16 && knocks >= 60 && names.doors === 2, `${names.shatter} shatters, ${knocks} knocks, ${names.doors} doors, ended in ${made.ended}`, 'see cues() in src/sound/cues.js, and landings() in src/picture/pieces.js for the knocks');
  const at = Math.round(replayFrom * RATE);
  const halves = [loudOf(made, 0, at), loudOf(made, at)];
  out.expect('the replay is as loud as the fight', replayFrom > 0 && halves[1] > halves[0] * 0.7 && halves[1] < halves[0] * 1.4, `loudest ${db(halves[0])} and ${db(halves[1])}`, 'see paceOf in src/sound/cues.js');
  out.note(`fight: ${(made.left.length / RATE).toFixed(1)} s, replay from ${replayFrom?.toFixed(1)} s, ${made.most} voices at most, ${Object.entries(names).map(([name, count]) => `${count} ${name}`).join(', ')}`);
}

export async function sound({ open }, out) {
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__afterglow.hold(true));
  const made = await soundsOf(page);
  eachSound(made, out);
  balance(made, out);
  await placing(page, out);
  await together(page, out);
  await wholeFight(page, out);
  await noon(open, out);
}
