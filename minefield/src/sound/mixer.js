import { windAt } from '../field/wind.js';
import { centreOf } from '../field/layout.js';
import { cutoffOf, delayOf } from './blasts.js';
import { grainsOf } from './rain.js';
import LOOPS from './loops.json';

export const MOST_VOICES = 8;
// A new sound takes the place of a playing one only when it is this much louder, or a wave would cut every sound short.
const STEALS = 1.25;
// Not less, or the three sounds of a single sod and its plate would already count as a crowd.
const ALONE = 3;
const CROWD = 0.7;
export const STOP = 0.04;
// -3.6 dBFS, so that nothing the page plays reaches -3 even when a whole wave falls at once.
export const CEILING = 0.66;
const KNEE = 0.45;

// The files are all cut to one level, so these set what is loud beside what.
const LEVEL = {
  tear: 0.58, thud: 0.64, crumbs: 0.2, plate: 1, 'flag-in': 0.5, 'flag-out': 0.2, cloth: 0.2, drum: 0.06, bell: 0.5, clack: 0.45,
  blast: 1.45, grain: 0.07, tick: 0.05, bird: 0.06,
};
// Because the three recordings are cut to one peak and not to one loudness.
const EVEN = { blast1: 1, blast2: 0.92, blast3: 1.04 };
const MEADOW = { birds: 0.095, insects: 0.029, wind: 0.058, flutter: 0.1 };
const FLUTTER_REACH = 4;

export function rounded(x) {
  const size = Math.abs(x);
  return size <= KNEE ? x : Math.sign(x) * (KNEE + (CEILING - KNEE) * Math.tanh((size - KNEE) / (CEILING - KNEE)));
}

export function heard([x, y, z], { eye, right }) {
  const [dx, dy, dz] = [x - eye[0], y - eye[1], z - eye[2]];
  const far = Math.hypot(dx, dy, dz) || 1;
  const side = (dx * right[0] + dy * right[1] + dz * right[2]) / far;
  return { far, loud: Math.min(2, Math.max(0.45, (9.5 / far) ** 0.8)), pan: Math.min(0.9, Math.max(-0.9, side * 2.2)) };
}

export const listenerOf = (camera) => {
  const m = camera.matrixWorld.elements;
  return { eye: camera.position.toArray(), right: [m[0], m[1], m[2]] };
};

export function createMixer({ context, buffers, output = context.destination }) {
  const node = (made, settings, to) => {
    for (const [name, value] of Object.entries(settings)) made[name].value = value;
    made.connect(to);
    return made;
  };
  const master = node(context.createGain(), { gain: 1 }, output);
  const shaper = context.createWaveShaper();
  // Over four times the full scale, because the curve holds its last value for everything beyond its ends.
  shaper.curve = Float32Array.from({ length: 8193 }, (_, i) => rounded((i / 4096 - 1) * 4));
  shaper.connect(master);
  const all = node(context.createGain(), { gain: 0.25 }, shaper);

  const gliding = (param, time) => {
    let now = param.value;
    return (value, when) => {
      if (Math.abs(value - now) < 0.01 * Math.max(0.02, Math.abs(now))) return;
      now = value;
      param.setTargetAtTime(value, when, time);
    };
  };

  function layer(name, pan, seconds = LOOPS.seconds[name], pace = 1, from = 0, glide = 0.4) {
    const panner = node(context.createStereoPanner(), { pan }, all);
    const gain = node(context.createGain(), { gain: 0 }, panner);
    const source = context.createBufferSource();
    source.buffer = buffers.get(name);
    Object.assign(source, { loop: true, loopStart: LOOPS.spare, loopEnd: LOOPS.spare + seconds });
    source.playbackRate.value = pace;
    source.connect(gain);
    source.start(0, LOOPS.spare + from);
    return { gain: gliding(gain.gain, glide), pan: gliding(panner.pan, 0.1) };
  }

  // Quicker than the wind, because the living things fall silent at the first blast.
  const birds = layer('birds', -0.15, undefined, 1, 0, 0.2);
  const insects = layer('insects', 0.3, undefined, 1, 0, 0.2);
  // The same recording twice, in two lengths and at two speeds, so that the two together do not come round for many minutes.
  const gusts = [layer('wind', -0.5), layer('wind', 0.55, LOOPS.seconds.wind - 5.3, 0.93, 9)];
  const flutter = layer('flutter', 0);
  // One gain for everything that happens once, so that R can close it at once, whatever is still to come on it.
  let bus = node(context.createGain(), { gain: 1 }, all);
  let voices = [];
  let live = [];
  // Kept apart from live, because hush() empties that whether or not the browser has stopped the sources.
  const unended = new Map();

  function source(name, pace, when, to) {
    const made = context.createBufferSource();
    made.buffer = buffers.get(name);
    made.playbackRate.value = pace;
    made.connect(to);
    made.start(when);
    return { source: made, end: when + made.buffer.duration / pace };
  }

  function keep(entry, kind, now) {
    live = live.filter((one) => one.end > now);
    live.push({ ...entry, kind });
    unended.set(entry.source, kind);
    entry.source.onended = () => unended.delete(entry.source);
  }

  function take(cue, when, listener) {
    const here = heard(cue.place, listener);
    const loud = cue.gain * LEVEL[cue.kind] * here.loud;
    voices = voices.filter((voice) => voice.end > when);
    if (voices.length >= MOST_VOICES) {
      const quietest = voices.reduce((a, b) => (b.loud < a.loud ? b : a));
      if (loud <= quietest.loud * STEALS) return false;
      quietest.gain.setValueAtTime(quietest.shown, when);
      quietest.gain.linearRampToValueAtTime(0, when + STOP);
      quietest.source.stop(when + STOP);
      voices.splice(voices.indexOf(quietest), 1);
    }
    const panner = node(context.createStereoPanner(), { pan: here.pan }, bus);
    // Quieter in a crowd, otherwise an opening wave adds up to more than a mine going off.
    const shown = loud / Math.sqrt(1 + CROWD * Math.max(0, voices.length - ALONE));
    const gain = node(context.createGain(), { gain: shown }, panner);
    const made = source(cue.name, cue.pace, when, gain);
    voices.push({ ...made, loud, shown, gain: gain.gain });
    keep(made, cue.kind, when);
    return true;
  }

  // Outside the eight voices: there are never more than ten, and none may be left out.
  function far(cue, when, listener) {
    const here = heard(cue.place, listener);
    const panner = node(context.createStereoPanner(), { pan: here.pan }, bus);
    const gain = node(context.createGain(), { gain: cue.gain * LEVEL[cue.kind] * here.loud * (EVEN[cue.name] ?? 1) }, panner);
    if (cue.kind !== 'blast') {
      keep(source(cue.name, cue.pace, when, gain), cue.kind, when);
      return { when, far: here.far };
    }
    const delay = delayOf(here.far);
    const dull = node(context.createBiquadFilter(), { frequency: cutoffOf(here.far), Q: 0.5 }, gain);
    keep(source(cue.name, cue.pace, when + delay, dull), cue.kind, when);
    return { when: when + delay, far: here.far, delay };
  }

  function rain(cue, when, listener) {
    const here = heard(cue.place, listener);
    const panner = node(context.createStereoPanner(), { pan: here.pan }, bus);
    const gain = node(context.createGain(), { gain: here.loud }, panner);
    const { grains, ticks } = grainsOf(cue.bin, cue.seed);
    for (const [kind, list] of [['grain', grains], ['tick', ticks]]) {
      for (const one of list) {
        const each = node(context.createGain(), { gain: LEVEL[kind] * one.gain }, gain);
        keep(source(one.name, one.pace, when + one.offset, each), 'rain', when);
      }
    }
  }

  return {
    master,
    rain,
    voices: (when = context.currentTime) => voices.filter((voice) => voice.end > when).length,
    sounding: () => [...unended.values()].filter((kind) => ['blast', 'rain', 'bird'].includes(kind)).length,
    play(cue, when, listener) {
      if (cue.kind === 'rain') return rain(cue, when, listener);
      if (cue.kind === 'blast' || cue.kind === 'bird') return far(cue, when, listener);
      return take(cue, when, listener);
    },
    meadow(now, flags, listener, when, shares = { birds: 1, insects: 1 }) {
      const { gust } = windAt(0, 0, now);
      birds.gain(MEADOW.birds * shares.birds, when);
      insects.gain(MEADOW.insects * shares.insects, when);
      gusts[0].gain(MEADOW.wind * (0.45 + 2.2 * gust), when);
      gusts[1].gain(MEADOW.wind * (0.45 + 2.2 * windAt(0, 0, now - 1.4).gust), when);
      let near = null;
      for (const square of flags) {
        const [x, z] = centreOf(square);
        const place = [x, 0.25, z];
        const off = Math.hypot(x - listener.eye[0], 0.25 - listener.eye[1], z - listener.eye[2]);
        if (off < (near?.off ?? FLUTTER_REACH)) near = { off, place };
      }
      flutter.gain(near ? MEADOW.flutter * (1 - near.off / FLUTTER_REACH) * (0.4 + 2 * gust) : 0, when);
      if (near) flutter.pan(heard(near.place, listener).pan, when);
    },
    hush(when) {
      const closed = bus;
      closed.gain.setValueAtTime(1, when);
      closed.gain.linearRampToValueAtTime(0, when + STOP);
      for (const one of live) one.source.stop(when + STOP);
      bus = node(context.createGain(), { gain: 1 }, all);
      voices = [];
      live = [];
    },
  };
}
