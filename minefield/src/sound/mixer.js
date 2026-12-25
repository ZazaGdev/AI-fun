import { windAt } from '../field/wind.js';
import { centreOf } from '../field/layout.js';
import LOOPS from './loops.json';

export const MOST_VOICES = 8;
// A new sound takes the place of a playing one only when it is this much louder, or a wave would cut every sound short.
const STEALS = 1.25;
const STOP = 0.04;
// -3.6 dBFS, so that nothing the page plays reaches -3 even when a whole wave falls at once.
export const CEILING = 0.66;
const KNEE = 0.45;

// The files are all cut to one level, so these set what is loud beside what.
const LEVEL = { tear: 0.3, thud: 0.34, crumbs: 0.12, plate: 0.24, 'flag-in': 0.5, 'flag-out': 0.2, cloth: 0.2, drum: 0.09, bell: 0.5, clack: 0.3 };
const MEADOW = { birds: 0.33, insects: 0.1, wind: 0.2, flutter: 0.3 };
const FLUTTER_REACH = 4;

export function rounded(x) {
  const size = Math.abs(x);
  return size <= KNEE ? x : Math.sign(x) * (KNEE + (CEILING - KNEE) * Math.tanh((size - KNEE) / (CEILING - KNEE)));
}

export function heard([x, y, z], { eye, right }) {
  const [dx, dy, dz] = [x - eye[0], y - eye[1], z - eye[2]];
  const far = Math.hypot(dx, dy, dz) || 1;
  const side = (dx * right[0] + dy * right[1] + dz * right[2]) / far;
  return { loud: Math.min(2, Math.max(0.45, (9.5 / far) ** 0.8)), pan: Math.min(0.9, Math.max(-0.9, side * 2.2)) };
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

  function layer(name, pan, seconds = LOOPS.seconds[name], pace = 1, from = 0) {
    const panner = node(context.createStereoPanner(), { pan }, all);
    const gain = node(context.createGain(), { gain: 0 }, panner);
    const source = context.createBufferSource();
    source.buffer = buffers.get(name);
    Object.assign(source, { loop: true, loopStart: LOOPS.spare, loopEnd: LOOPS.spare + seconds });
    source.playbackRate.value = pace;
    source.connect(gain);
    source.start(0, LOOPS.spare + from);
    return { gain: gliding(gain.gain, 0.4), pan: gliding(panner.pan, 0.1) };
  }

  const birds = layer('birds', -0.15);
  const insects = layer('insects', 0.3);
  // The same recording twice, in two lengths and at two speeds, so that the two together do not come round for many minutes.
  const gusts = [layer('wind', -0.5), layer('wind', 0.55, LOOPS.seconds.wind - 5.3, 0.93, 9)];
  const flutter = layer('flutter', 0);
  let voices = [];

  function end(voice, when) {
    voice.gain.setTargetAtTime(0, when, STOP / 4);
    voice.source.stop(when + STOP);
  }

  return {
    master,
    voices: (when = context.currentTime) => voices.filter((voice) => voice.end > when).length,
    play(cue, when, listener) {
      const here = heard(cue.place, listener);
      const loud = cue.gain * LEVEL[cue.kind] * here.loud;
      voices = voices.filter((voice) => voice.end > when);
      if (voices.length >= MOST_VOICES) {
        const quietest = voices.reduce((a, b) => (b.loud < a.loud ? b : a));
        if (loud <= quietest.loud * STEALS) return false;
        end(quietest, when);
        voices.splice(voices.indexOf(quietest), 1);
      }
      const panner = node(context.createStereoPanner(), { pan: here.pan }, all);
      const gain = node(context.createGain(), { gain: loud }, panner);
      const source = context.createBufferSource();
      source.buffer = buffers.get(cue.name);
      source.playbackRate.value = cue.pace;
      source.connect(gain);
      source.start(when);
      voices.push({ end: when + source.buffer.duration / cue.pace, loud, source, gain: gain.gain });
      return true;
    },
    meadow(now, flags, listener, when) {
      const { gust } = windAt(0, 0, now);
      birds.gain(MEADOW.birds, when);
      insects.gain(MEADOW.insects, when);
      gusts[0].gain(MEADOW.wind * (0.45 + 2.2 * gust), when);
      gusts[1].gain(MEADOW.wind * (0.45 + 2.2 * windAt(0, 0, now - 1.4).gust), when);
      let near = null;
      for (const square of flags) {
        const [x, z] = centreOf(square);
        const place = [x, 0.25, z];
        const far = Math.hypot(x - listener.eye[0], 0.25 - listener.eye[1], z - listener.eye[2]);
        if (far < (near?.far ?? FLUTTER_REACH)) near = { far, place };
      }
      flutter.gain(near ? MEADOW.flutter * (1 - near.far / FLUTTER_REACH) * (0.4 + 2 * gust) : 0, when);
      if (near) flutter.pan(heard(near.place, listener).pan, when);
    },
    hush(when) {
      for (const voice of voices) end(voice, when);
      voices = [];
    },
  };
}
