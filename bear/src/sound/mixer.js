// The graph of Web Audio, the same for the page and for scripts/sound/render.mjs.
import { BEDS, SINGLES } from './levels.js';

const file = (name) => new URL(`./files/${name}.mp3`, import.meta.url).href;

// Every loop file has this much of its own end before it, because decoders of mp3 put silences of different length in front.
export const SPARE = 0.1;
// `seconds` must be typed again after scripts/sound/loops.py ran with new numbers, because a loop closes only at its exact length.
// `wide` loops play twice, apart and at two speeds, because one mono loop sits like a radio in the middle.
export const LOOPS = {
  falls: { seconds: 16, wide: 0.5 },
  river: { seconds: 16, wide: 0.7 },
  birds: { seconds: 24, wide: 0.7 },
  wind: { seconds: 16, wide: 0.6 },
  crickets: { seconds: 16, wide: 0.6 },
  breath: { seconds: 14.8, wide: 0 },
};
const SECOND = { pace: 0.93, from: 0.45 };
const GLIDE = 0.18;
// Under -1 dBFS (0.891), because what plays the sound afterwards lifts peaks a little.
const CEILING = 0.86;
const KNEE = 0.55;
const ROOM = { seconds: 0.35, share: 0.5 };

export const FILES = [...BEDS, ...SINGLES];
export const filesFor = () => FILES.map((name) => [name, file(name)]);

export function rounded(x) {
  const size = Math.abs(x);
  return size <= KNEE ? x : Math.sign(x) * (KNEE + (CEILING - KNEE) * Math.tanh((size - KNEE) / (CEILING - KNEE)));
}

function roomOf(context) {
  const count = Math.round(ROOM.seconds * context.sampleRate);
  const buffer = context.createBuffer(2, count, context.sampleRate);
  let seed = 5484;
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let low = 0;
    for (let i = 0; i < count; i++) {
      seed = (seed * 48271) % 2147483647;
      low += 0.35 * (seed / 1073741823.5 - 1 - low);
      // Silent at first, because the walls are a step away.
      data[i] = i < count * 0.03 ? 0 : low * (1 - i / count) ** 3;
    }
  }
  return buffer;
}

export function createMixer({ context, buffers, output = context.destination }) {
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
  const limiter = node(context.createDynamicsCompressor(), { threshold: -10, knee: 8, ratio: 6, attack: 0.003, release: 0.25 }, quarter);
  const all = node(context.createGain(), { gain: 1 }, limiter);
  const own = node(context.createGain(), { gain: 1 }, all);
  const room = context.createConvolver();
  room.buffer = roomOf(context);
  room.connect(all);
  const send = node(context.createGain(), { gain: 0 }, room);
  own.connect(send);

  const gliding = (param) => {
    let now = param.value;
    return (value) => {
      if (Math.abs(value - now) < 1e-4 * Math.max(1, Math.abs(now))) return;
      now = value;
      param.setTargetAtTime(value, context.currentTime, GLIDE);
    };
  };

  const begin = context.currentTime + 0.02;
  const loops = BEDS.map((name, i) => {
    const { seconds, wide } = LOOPS[name];
    const gain = node(context.createGain(), { gain: 0 }, name === 'breath' ? own : all);
    const dull = node(context.createBiquadFilter(), { frequency: 14000, Q: 0.4 }, gain);
    const paces = [];
    for (const [side, share, speed] of wide ? [[-wide, 0, 1], [wide, SECOND.from, SECOND.pace]] : [[0, 0, 1]]) {
      const source = context.createBufferSource();
      source.buffer = buffers.get(name);
      Object.assign(source, { loop: true, loopStart: SPARE, loopEnd: SPARE + seconds });
      source.playbackRate.value = speed;
      const rate = gliding(source.playbackRate);
      paces.push((pace) => rate(pace * speed));
      source.connect(node(context.createStereoPanner(), { pan: side }, dull));
      source.start(begin, SPARE + ((share + i / BEDS.length) % 1) * seconds);
    }
    return { name, paces, gain: gliding(gain.gain), cutoff: gliding(dull.frequency) };
  });
  const roomShare = gliding(send.gain);

  function once({ name, gain, pace, pan, cutoff, own: near }) {
    const out = node(context.createStereoPanner(), { pan }, near ? own : all);
    const level = node(context.createGain(), { gain }, out);
    const dull = node(context.createBiquadFilter(), { frequency: cutoff, Q: 0.4 }, level);
    const source = context.createBufferSource();
    source.buffer = buffers.get(name);
    source.playbackRate.value = pace;
    source.connect(dull);
    source.onended = () => out.disconnect();
    source.start();
  }

  return {
    output: master,
    once,
    update(beds, inside) {
      for (const loop of loops) {
        const { gain, cutoff, pace } = beds[loop.name];
        loop.gain(gain);
        loop.cutoff(cutoff);
        for (const rate of loop.paces) rate(pace);
      }
      roomShare(inside * ROOM.share);
    },
  };
}
