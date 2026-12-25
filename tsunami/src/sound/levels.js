import { clamp, hash2, mix, smooth } from '../ground/noise.js';
import { CELLS, centre } from './field.js';

export const MOST = { surf: 0.36, gulls: 0.45, sand: 0.22, roar: 1, breakers: 0.9, body: 0.95, flood: 0.55, trickle: 0.3, rumble: 1 };
export const LAYERS = Object.keys(MOST);

// Points of the event in seconds and the share of the loudness there: these follow the script and not the water, because the
// calm sea hardly moves in the simulation and the low rumble comes through the ground before the wave is there.
const STORY = {
  surf: [[0, 1], [12, 1], [19, 0.4], [27, 0.05], [31, 0], [112, 0], [165, 0.55]],
  gulls: [[0, 1], [12, 1], [17, 0.45], [23, 0]],
  sand: [[11.5, 0], [16, 1], [21, 0.8], [29, 0]],
  // The town still drains fast in the simulation at 200 s, and without this the event would have no quiet end.
  drain: [[95, 1], [130, 0.68], [165, 0.36], [200, 0.2]],
  rumble: [[18, 0], [26, 0.12], [36, 0.35], [44.5, 0.7], [46.5, 1], [62, 0.85], [90, 0.4], [125, 0.14], [165, 0]],
};
const SHORE = 4;
const DRAINED = -45;
const TOWN = [90, 0];

// Metres within which nearer is not louder any more, because one stands in the noise and not beside it.
const AROUND = 22;
const AIR = 130;
const DULL = 380;
const BRIGHT = 13000;
const UNDER = { cutoff: 380, loud: 0.65 };

// Below `from` nothing is heard, because the calm sea of the simulation always moves a little. `full` is the sum over the water at which a layer is as loud as it gets, `bend` how fast it falls below that: under 0.5 the
// quiet parts come nearer to the loud ones, because small speakers would lose them otherwise.
const HEARD = {
  roar: { from: 0.12, full: 300, bend: 0.42 }, breakers: { from: 0.01, full: 150, bend: 0.5 }, body: { from: 0.12, full: 300, bend: 0.36 },
  flood: { from: 0.006, full: 0.5, bend: 0.5 }, trickle: { from: 0.002, full: 0.2, bend: 0.4 },
};
// Different and slow, so that the parts of the roar move against each other and no loop is heard as one.
const SWAY = { roar: [11.3, 0.13, 0], breakers: [7.1, 0.2, 2], body: [16.9, 0.24, 4], flood: [9.7, 0.12, 1] };

export function along(points, time) {
  if (time <= points[0][0]) return points[0][1];
  const next = points.findIndex(([at]) => at > time);
  if (next < 0) return points.at(-1)[1];
  const [[t0, a], [t1, b]] = [points[next - 1], points[next]];
  return mix(a, b, (time - t0) / (t1 - t0));
}

const sway = (name, time) => {
  const [period, how, from] = SWAY[name];
  return 1 - how * (0.5 + 0.5 * Math.sin((2 * Math.PI * time) / period + from));
};
const bright = (share) => DULL * (BRIGHT / DULL) ** clamp(share, 0, 1);
const share = (sum, { from, full, bend }) => clamp((sum - from) / full, 0, 1) ** bend;

const CENTRES = Array.from({ length: CELLS }, (_, cell) => centre(cell));

export function gather(values, eye, right) {
  let [all, high, side] = [0, 0, 0];
  for (let cell = 0; cell < CELLS; cell++) {
    const value = values[cell];
    if (value < 1e-4) continue;
    const dx = CENTRES[cell][0] - eye[0];
    const dz = CENTRES[cell][1] - eye[2];
    const far = Math.sqrt(dx * dx + dz * dz + eye[1] * eye[1]);
    const here = value / (far * far + AROUND * AROUND);
    all += here;
    high += here * Math.exp(-far / AIR);
    side += (here * (dx * right[0] + dz * right[1])) / (far + AROUND);
  }
  return { all, high, side: all > 0 ? side / all : 0, clear: all > 0 ? high / all : 0 };
}

export function createLevels() {
  const out = Object.fromEntries(LAYERS.map((name) => [name, { gain: 0, cutoff: BRIGHT, pan: 0 }]));
  let known = { number: -1, eye: [], right: [], loud: null, thin: null };

  function heard(field, eye, right) {
    const same = known.number === field.number && known.eye.every((v, k) => v === eye[k]) && known.right.every((v, k) => v === right[k]);
    if (!same || !known.loud) known = { number: field.number, eye: [...eye], right: [...right], loud: gather(field.power, eye, right), thin: gather(field.run, eye, right) };
    return known;
  }

  return {
    out,
    update({ field, time, eye, right, under = false }) {
      const { loud, thin } = heard(field, eye, right);
      const line = (x) => {
        const far = Math.hypot(x - eye[0], eye[1]);
        return { loud: 1 / (1 + (far / 55) ** 1.3), cutoff: bright(Math.exp(-far / (2 * AIR))), pan: ((x - eye[0]) * right[0]) / (far + AROUND) };
      };
      const set = (name, part, cutoff, pan) => {
        out[name].gain = MOST[name] * clamp(part, 0, 1) * (under ? UNDER.loud : 1);
        out[name].cutoff = under ? Math.min(cutoff, UNDER.cutoff) : cutoff;
        out[name].pan = clamp(pan, -0.8, 0.8);
      };
      const shore = line(SHORE);
      const drained = line(DRAINED);
      set('surf', along(STORY.surf, time) * shore.loud, shore.cutoff, shore.pan);
      set('gulls', under ? 0 : along(STORY.gulls, time) / (1 + eye[1] / 90), BRIGHT, 0.6 * shore.pan);
      set('sand', along(STORY.sand, time) * drained.loud, drained.cutoff, drained.pan);

      const roar = share(loud.all, HEARD.roar);
      const clear = bright(0.15 + 0.95 * Math.sqrt(loud.clear));
      set('roar', roar * sway('roar', time), clear, loud.side);
      set('breakers', share(loud.high, HEARD.breakers) * sway('breakers', time), clear, loud.side);
      set('body', share(loud.all, HEARD.body) * sway('body', time), Math.min(700, clear), 0.5 * loud.side);
      // Behind the roar nobody hears a street run, and both together would only be more hiss.
      const covered = 1 - 0.6 * roar;
      const wet = bright(0.35 + 0.65 * Math.sqrt(thin.clear));
      const drain = along(STORY.drain, time);
      set('flood', share(thin.all, HEARD.flood) * sway('flood', time) * covered * drain, wet, thin.side);
      set('trickle', share(thin.high, HEARD.trickle) * covered * covered * smooth(60, 120, time) * drain, wet, thin.side);
      const away = Math.hypot(TOWN[0] - eye[0], eye[1], TOWN[1] - eye[2]);
      set('rumble', along(STORY.rumble, time) / (1 + away / 420), 220, 0);
      return out;
    },
  };
}

export const LONG = { 'wood-long': 2.45, 'wood-short': 1.75, planks: 2.6, house: 6, creak: 2.7, 'slam-big': 3.2, 'slam-small': 3.2 };
const WOOD = ['wood-long', 'wood-short', 'planks'];
const SOUND_OF = {
  infill: { of: WOOD, loud: 0.8 }, shopfront: { of: WOOD, loud: 0.7 }, door: { of: ['wood-short', 'planks'], loud: 0.6 },
  shutter: { of: ['wood-short', 'creak'], loud: 0.5 }, furniture: { of: ['planks', 'wood-short'], loud: 0.4 },
  fence: { of: ['planks', 'wood-short'], loud: 0.5 }, awning: { of: ['creak', 'planks'], loud: 0.35 },
  railing: { of: ['creak'], loud: 0.4 }, lamp: { of: ['creak'], loud: 0.45 }, pole: { of: ['creak', 'wood-long'], loud: 0.6 },
  tree: { of: ['wood-long', 'creak'], loud: 0.65 }, palm: { of: ['wood-long', 'creak'], loud: 0.65 }, 'sea wall': { of: ['slam-big'], loud: 0.9 },
};
const FALLS = { collapse: { of: ['house', 'wood-long'], loud: 1.1, pace: 0.9 }, settles: { of: ['house', 'creak'], loud: 0.8, pace: 0.7 } };
// Two voices are kept free for houses, because dozens of planks break in the seconds in which the houses fall.
export const LIMITS = { voices: 10, small: 8, apart: 0.14, same: 0.6, least: 0.03 };
const REACH = 32;
// Because mp3 adds silence at the end of a file, and its voice is held until that is over.
const ENDS = 0.2;

export function placed(at, eye, right, under = false) {
  const [dx, dy, dz] = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const far = Math.hypot(dx, dy, dz);
  return {
    loud: (1 / (1 + (far / REACH) ** 1.4)) * (under ? UNDER.loud : 1),
    cutoff: under ? UNDER.cutoff : bright(Math.exp(-far / (1.6 * AIR))),
    pan: clamp((dx * right[0] + dz * right[1]) / (far + 8), -0.85, 0.85),
  };
}

function soundOf({ kind, how, size = [1, 1, 1], power = 0 }) {
  if (how === 'slam') return { of: power > 8000 ? ['slam-big', 'slam-small'] : ['slam-small'], loud: clamp(0.35 + power / 16000, 0, 1), pace: 0.9 };
  if (FALLS[how]) return { ...FALLS[how], big: true };
  const found = SOUND_OF[kind];
  return found && { ...found, loud: found.loud * clamp(0.55 + 0.12 * Math.hypot(...size), 0.6, 1.3), pace: 1 };
}

export function createSingles(seed = 7) {
  let number;
  let playing;
  let last;
  const lastOf = new Map();
  const restart = () => {
    number = 0;
    playing = [];
    last = -Infinity;
    lastOf.clear();
  };
  restart();
  return {
    restart,
    take(events, { time, eye, right, under }) {
      playing = playing.filter((end) => end > time);
      if (!events.length) return [];
      const early = time - last < LIMITS.apart;
      const wanted = [];
      for (const event of events) {
        const sound = soundOf(event);
        if (!sound || (early && !sound.big)) continue;
        const loud = sound.loud * placed(event.at, eye, right, under).loud;
        if (loud >= LIMITS.least) wanted.push({ event, sound, loud });
      }
      wanted.sort((a, b) => Boolean(b.sound.big) - Boolean(a.sound.big) || b.loud - a.loud);
      for (const { event, sound } of wanted) {
        if (playing.length >= (sound.big ? LIMITS.voices : LIMITS.small)) break;
        const first = sound.big ? 0 : Math.floor(hash2(number, 1, seed) * sound.of.length);
        const name = sound.of.map((_, k) => sound.of[(first + k) % sound.of.length]).find((one) => time - (lastOf.get(one) ?? -Infinity) >= LIMITS.same);
        if (!name) continue;
        const pace = sound.pace * mix(0.82, 1.12, hash2(number, 2, seed));
        const gain = sound.loud * mix(0.85, 1, hash2(number, 3, seed));
        number++;
        last = time;
        lastOf.set(name, time);
        playing.push(time + LONG[name] / pace + ENDS);
        return [{ name, pace, gain, at: event.at }];
      }
      return [];
    },
  };
}
