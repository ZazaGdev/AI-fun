import { LAYERS, LONG, createLevels, createSingles, placed } from './levels.js';

const file = (name) => new URL(`./files/${name}.mp3`, import.meta.url).href;

// Every loop file has this much of its own end before it, because decoders of mp3 put silences of different length in front.
export const SPARE = 0.1;
// `seconds` must be typed again after scripts/sound/loops.py ran with new numbers, because a loop closes only at its exact length.
// `wide` layers play twice from different places and at different speeds, because one mono loop sits like a radio in the middle.
export const LOOPS = {
  surf: { file: 'surf', seconds: 18, wide: 0.55 },
  gulls: { file: 'gulls', seconds: 18, wide: 0.4 },
  sand: { file: 'sand', seconds: 8, wide: 0.6 },
  roar: { file: 'roar', seconds: 16, wide: 0.6 },
  breakers: { file: 'breakers', seconds: 16, wide: 0.6 },
  body: { file: 'breakers', seconds: 16, wide: 0.4, pace: 0.5 },
  flood: { file: 'flood', seconds: 16, wide: 0.6 },
  trickle: { file: 'trickle', seconds: 12, wide: 0.6 },
  rumble: { file: 'rumble', seconds: 16, wide: 0 },
};
const SECOND = { pace: 0.93, from: 0.45 };
// Quick enough for a jump to another view and slow enough that it does not click.
const GLIDE = 0.09;
const SINGLES_LOUD = 1.35;
// Under -1 dBFS (0.891), because what plays or codes the sound afterwards lifts peaks a little.
const CEILING = 0.86;
const KNEE = 0.55;

export const FILES = [...new Set([...Object.values(LOOPS).map((one) => one.file), ...Object.keys(LONG)])];
export const filesFor = () => FILES.map((name) => [name, file(name)]);

export function rounded(x) {
  const size = Math.abs(x);
  return size <= KNEE ? x : Math.sign(x) * (KNEE + (CEILING - KNEE) * Math.tanh((size - KNEE) / (CEILING - KNEE)));
}

export function createMixer({ context, buffers, seed = 7, output = context.destination }) {
  const node = (made, settings, to) => {
    for (const [name, value] of Object.entries(settings)) made[name].value = value;
    made.connect(to);
    return made;
  };
  const master = node(context.createGain(), { gain: 1 }, output);
  // After the limiter, because its first milliseconds let the beginning of a hit through.
  const last = context.createWaveShaper();
  // Over four times the full scale, because the curve holds its last value for everything beyond its ends.
  last.curve = Float32Array.from({ length: 8193 }, (_, i) => rounded((i / 4096 - 1) * 4));
  last.connect(master);
  const quarter = node(context.createGain(), { gain: 0.25 }, last);
  const limiter = node(context.createDynamicsCompressor(), { threshold: -12, knee: 10, ratio: 8, attack: 0.003, release: 0.25 }, quarter);
  const all = node(context.createGain(), { gain: 1 }, limiter);
  const hits = node(context.createGain(), { gain: SINGLES_LOUD }, all);

  const gliding = (param) => {
    let now = param.value;
    return (value) => {
      if (Math.abs(value - now) < 1e-4 * Math.max(1, Math.abs(now))) return;
      now = value;
      param.setTargetAtTime(value, context.currentTime, GLIDE);
    };
  };

  const begin = context.currentTime + 0.02;
  const layers = Object.fromEntries(LAYERS.map((name, i) => {
    const { file: from, seconds, wide, pace = 1 } = LOOPS[name];
    const pan = context.createStereoPanner();
    const gain = node(context.createGain(), { gain: 0 }, pan);
    const dull = node(context.createBiquadFilter(), { frequency: 8000, Q: 0.4 }, gain);
    pan.connect(all);
    for (const [side, share, speed] of wide ? [[-wide, 0, 1], [wide, SECOND.from, SECOND.pace]] : [[0, 0, 1]]) {
      const source = context.createBufferSource();
      source.buffer = buffers.get(from);
      Object.assign(source, { loop: true, loopStart: SPARE, loopEnd: SPARE + seconds });
      source.playbackRate.value = pace * speed;
      source.connect(node(context.createStereoPanner(), { pan: side }, dull));
      source.start(begin, SPARE + ((share + i / LAYERS.length) % 1) * seconds);
    }
    return [name, { gain: gliding(gain.gain), cutoff: gliding(dull.frequency), pan: gliding(pan.pan) }];
  }));

  const levels = createLevels();
  const singles = createSingles(seed);
  const voices = new Set();

  function once({ name, pace, gain, at }, { eye, right, under }) {
    const here = placed(at, eye, right, under);
    const pan = node(context.createStereoPanner(), { pan: here.pan }, hits);
    const level = node(context.createGain(), { gain: here.loud * gain }, pan);
    const dull = node(context.createBiquadFilter(), { frequency: here.cutoff, Q: 0.4 }, level);
    const source = context.createBufferSource();
    source.buffer = buffers.get(name);
    source.playbackRate.value = pace;
    source.connect(dull);
    const voice = { at, loud: gain, source, gain: gliding(level.gain), cutoff: gliding(dull.frequency), pan: gliding(pan.pan) };
    source.onended = () => {
      voices.delete(voice);
      pan.disconnect();
    };
    voices.add(voice);
    source.start();
  }

  return {
    output: master, limiter, levels: levels.out,
    get voices() { return voices.size; },
    update(state, events = []) {
      const heard = levels.update(state);
      for (const name of LAYERS) for (const what of ['gain', 'cutoff', 'pan']) layers[name][what](heard[name][what]);
      for (const voice of voices) {
        const here = placed(voice.at, state.eye, state.right, state.under);
        voice.gain(here.loud * voice.loud);
        voice.cutoff(here.cutoff);
        voice.pan(here.pan);
      }
      const picked = singles.take(events, state);
      for (const one of picked) once(one, state);
      return picked;
    },
    restart() {
      singles.restart();
      for (const voice of voices) {
        voice.gain(0);
        voice.loud = 0;
        voice.source.stop(context.currentTime + GLIDE * 6);
      }
    },
  };
}
