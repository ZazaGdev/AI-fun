import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VIEWS } from '../src/camera/rise.js';
import { EVENT_END } from '../src/event/script.js';
import { groundHeight } from '../src/ground/height.js';
import { createField } from '../src/sound/field.js';
import { LAYERS, LIMITS, LONG, MOST, createLevels, createSingles, placed } from '../src/sound/levels.js';
import { FILES, LOOPS, SPARE, rounded } from '../src/sound/mixer.js';
import { ON_BY_DEFAULT, soundWanted } from '../src/sound/sound.js';

const FILES_AT = new URL('../src/sound/files/', import.meta.url);

// Depths and speeds were taken from a trace of the real event, so that a pass here says something about it.
function madeUp(time) {
  const front = time < 24 ? -Infinity : time < 46 ? -390 + (time - 24) * 20.5 : Math.min(330, 60 + (time - 46) * 9);
  const calms = Math.exp(-Math.max(0, time - 46) / 7);
  return (x, z) => {
    if (x < front) return { depth: 4.5, level: groundHeight(x, z) + 4.5, u: front - x < 120 && time < 60 ? 18 * calms + 1 : 2 + 5 * calms, w: 0 };
    if (time > 46 && x < 330) return x < 60 ? null : { depth: 0.4, level: groundHeight(x, z) + 0.4, u: -1.5 * Math.exp(-(time - 46) / 60), w: 0 };
    return x < (time < 12 ? 0 : -60) ? { depth: 2, level: 0, u: -2.5, w: 0 } : null;
  };
}

const facing = ({ from, to }) => {
  const [x, z] = [to[0] - from[0], to[2] - from[2]];
  const long = Math.hypot(x, z);
  return [-z / long, x / long];
};

function heard(time, view = VIEWS.beach, more = {}) {
  const field = createField(madeUp(time));
  field.read();
  return createLevels().update({ field, time, eye: view.from, right: facing(view), ...more });
}

const FLOWS = ['roar', 'breakers', 'body', 'flood', 'trickle', 'rumble'];
const loud = (out, names = FLOWS) => names.reduce((sum, name) => sum + out[name].gain ** 2, 0) ** 0.5;

describe('what the event sounds like', () => {
  it('is calm at first, with surf and gulls and without a roar', () => {
    const calm = heard(5);
    expect(calm.gulls.gain).toBeGreaterThan(0.2);
    expect(calm.surf.gain).toBeGreaterThan(0.1);
    expect(loud(calm)).toBeLessThan(0.02);
  });

  it('grows to the hit and falls after it', () => {
    const at = [22, 30, 38, 46].map((time) => loud(heard(time)));
    for (let k = 1; k < at.length; k++) expect(at[k]).toBeGreaterThan(at[k - 1] * 1.2);
    expect(loud(heard(75))).toBeLessThan(at[3] * 0.6);
    expect(loud(heard(200))).toBeLessThan(at[3] * 0.25);
  });

  it('ends quietly, also where the water still runs as fast as in the flood', () => {
    const field = createField(madeUp(60));
    field.read();
    const at = (time) => loud(createLevels().update({ field, time, eye: VIEWS.street.from, right: facing(VIEWS.street) }), ['flood', 'trickle']);
    expect(at(95)).toBeGreaterThan(0.1);
    expect(at(200)).toBeLessThan(at(95) * 0.35);
  });

  it('is nearly still before the wave', () => expect(loud(heard(23), LAYERS)).toBeLessThan(loud(heard(5), LAYERS) * 0.4));

  it('has no gulls once the sea has left, and never again', () => {
    for (let time = 23; time <= EVENT_END; time += 3) expect(heard(time).gulls.gain).toBe(0);
  });

  it('is louder and brighter near the water than far from it', () => {
    const [near, far] = [70, 230].map((x) => heard(47, { from: [x, 6, 4], to: [0, 2, 4] }));
    expect(near.roar.gain).toBeGreaterThan(far.roar.gain * 1.2);
    expect(near.roar.cutoff).toBeGreaterThan(far.roar.cutoff * 1.3);
  });

  it('is softer and duller high above', () => {
    const [low, high] = [6, 160].map((y) => heard(47, { from: [90, y, 4], to: [0, 2, 4] }));
    expect(high.roar.gain).toBeLessThan(low.roar.gain * 0.8);
    expect(high.breakers.gain).toBeLessThan(low.breakers.gain * 0.6);
    expect(high.roar.cutoff).toBeLessThan(low.roar.cutoff * 0.7);
  });

  it('comes from the side where the water is', () => {
    expect(heard(44, { from: [90, 5, 0], to: [90, 5, -50] }).roar.pan).toBeLessThan(-0.3);
    expect(heard(44, { from: [90, 5, 0], to: [90, 5, 50] }).roar.pan).toBeGreaterThan(0.3);
  });

  it('is muffled under water', () => {
    const under = heard(50, VIEWS.beach, { under: true });
    for (const name of LAYERS) expect(under[name].cutoff).toBeLessThan(500);
  });

  it('gives finite numbers within their limits for every view over the whole event', () => {
    for (const view of Object.values(VIEWS)) for (let time = 0; time <= EVENT_END + 10; time += 2.5) for (const under of [false, true]) {
      const out = heard(time, view, { under });
      for (const name of LAYERS) {
        const { gain, cutoff, pan } = out[name];
        expect(gain >= 0 && gain <= MOST[name], `${name} at ${time} s: gain ${gain}`).toBe(true);
        expect(cutoff >= 100 && cutoff <= 20000, `${name} at ${time} s: cutoff ${cutoff}`).toBe(true);
        expect(Math.abs(pan) <= 0.8, `${name} at ${time} s: pan ${pan}`).toBe(true);
      }
    }
  });

  it('goes to calm when the simulation has no water to show, as right after a restart', () => {
    const field = createField(() => null);
    field.read();
    const out = createLevels().update({ field, time: 0, eye: VIEWS.beach.from, right: [0, 1] });
    for (const name of FLOWS) expect(out[name].gain).toBe(0);
  });

  it('counts a slam once for each place the front reaches on land', () => {
    let now = madeUp(40);
    const field = createField((x, z) => now(x, z));
    field.read();
    expect(field.slams).toEqual([]);
    now = madeUp(50);
    field.read();
    const { length } = field.slams;
    expect(length).toBeGreaterThan(5);
    field.read();
    expect(field.slams).toEqual([]);
  });
});

describe('single sounds of what breaks', () => {
  const [eye, right] = [[100, 10, 0], [0, 1]];
  const many = (count) => Array.from({ length: count }, (_, k) => ({ kind: ['infill', 'door', 'fence', 'tree', 'glass'][k % 5], how: 'breaks', at: [60 + (k % 9) * 10, 4, (k % 7) * 8 - 24], size: [3, 2, 0.3] }));

  it('are few at once, apart in time, and the same in every run', () => {
    const run = () => {
      const singles = createSingles();
      const out = [];
      for (let step = 0; step < 900; step++) for (const one of singles.take(many(12), { time: step / 60, eye, right })) out.push({ time: step / 60, ...one });
      return out;
    };
    const got = run();
    expect(got.length).toBeGreaterThan(20);
    for (const { time } of got) expect(got.filter((one) => one.time <= time && one.time + LONG[one.name] / one.pace > time).length).toBeLessThanOrEqual(LIMITS.small);
    for (let k = 1; k < got.length; k++) expect(got[k].time - got[k - 1].time).toBeGreaterThanOrEqual(LIMITS.apart - 1e-9);
    expect(run()).toEqual(got);
  });

  it('let a house be heard in the middle of breaking planks', () => {
    const singles = createSingles();
    for (let step = 0; step < 300; step++) singles.take(many(12), { time: step / 60, eye, right });
    const house = { kind: 'timber', how: 'collapse', at: [120, 6, 10], size: [10, 7, 10] };
    expect(singles.take([...many(5), house], { time: 5, eye, right }).map(({ name }) => name)).toEqual(['house']);
  });

  it('stay silent for what has no recording and for what is too far away', () => {
    const singles = createSingles();
    expect(singles.take([{ kind: 'glass', how: 'breaks', at: eye, size: [1, 1, 1] }], { time: 0, eye, right })).toEqual([]);
    expect(singles.take([{ kind: 'door', how: 'breaks', at: [-5000, 0, 0], size: [1, 2, 0.1] }], { time: 0, eye, right })).toEqual([]);
  });

  it('are louder near by', () => expect(placed([105, 10, 0], eye, right).loud).toBeGreaterThan(3 * placed([220, 10, 0], eye, right).loud));
});

function secondsOf(bytes) {
  const RATES = [44100, 48000, 32000];
  const KBITS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  let at = 0;
  let seconds = 0;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xfe) !== 0xfa) throw new Error(`Not a frame of MPEG 1 layer 3 at byte ${at}: write the file with scripts/sound/loops.py.`);
    const rate = RATES[(bytes[at + 2] >> 2) & 3];
    at += Math.floor((144000 * KBITS[bytes[at + 2] >> 4]) / rate) + ((bytes[at + 2] >> 1) & 1);
    seconds += 1152 / rate;
  }
  return seconds;
}

describe('the sound files', () => {
  it('are all there, none is left over, and stay under 2 MB together', () => {
    const there = readdirSync(FILES_AT);
    expect(there.map((name) => name.replace('.mp3', '')).sort()).toEqual([...FILES].sort());
    expect(there.reduce((sum, name) => sum + statSync(new URL(name, FILES_AT)).size, 0)).toBeLessThan(2e6);
  });

  it('are as long as the tables say, with the spare time around each loop', () => {
    const longer = (name, wanted) => {
      const over = secondsOf(readFileSync(new URL(`${name}.mp3`, FILES_AT))) - wanted;
      expect(over >= 0 && over < 0.12, `${name} is ${over.toFixed(3)} s longer than its table says: type the seconds of scripts/sound/loops.py into the table`).toBe(true);
    };
    for (const { file, seconds } of Object.values(LOOPS)) longer(file, seconds + 2 * SPARE);
    for (const [name, seconds] of Object.entries(LONG)) longer(name, seconds);
  });

  it('never leave the mixer over -1 dBFS', () => {
    for (let x = -8; x <= 8; x += 0.01) expect(Math.abs(rounded(x))).toBeLessThan(10 ** (-1 / 20));
    expect(rounded(0.3)).toBe(0.3);
  });
});

describe('the choice of the viewer', () => {
  it('is on until it was changed, also where nothing can be kept', () => {
    const kept = (value) => () => ({ getItem: () => value });
    expect(ON_BY_DEFAULT).toBe(true);
    expect(soundWanted(kept(null))).toBe(ON_BY_DEFAULT);
    expect(soundWanted(kept('off'))).toBe(false);
    expect(soundWanted(kept('on'))).toBe(true);
    expect(soundWanted(() => { throw new Error('the locked frame refuses it'); })).toBe(ON_BY_DEFAULT);
  });
});
