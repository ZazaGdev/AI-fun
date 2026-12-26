import { loops, samplesOf, SOUNDS } from './synth.js';

export const MOST_VOICES = 24;
export const LOUD = {
  hit: 1, shot: 0.82, theirShot: 0.4, shatter: 0.48, land: 0.2, clank: 0.17, wall: 0.16, glass: 0.11, doors: 0.2,
  throw: 0.24, take: 0.15, pass: 0.22, ready: 0.035, wood: 0.17, china: 0.11, roll: 0.3, brake: 0.08, morning: 0.014,
  flutter: 0.2, thud: 0.2, pick: 0.13, rustle: 0.07, rest: 0.15, tick: 0.17, rails: 0.2, air: 0.008,
};
// The air of a place goes on at its own speed and through a restart.
export const AMBIENT = new Set(['morning', 'air']);
// Being hit mostly happens in standing time, where the pitch of the rate would make it a rumble.
const LEAST_PITCH = { hit: 0.8 };
// Rounded off above the knee, or a heap of sounds at once would clip.
const KNEE = 0.6;
const ROOM = 0.2;

export const pitchOf = (rate) => 0.45 + 0.55 * Math.min(1, Math.max(0, rate));

function ceiling(context) {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 1024 - 1;
    const over = Math.abs(x) - KNEE;
    curve[i] = over <= 0 ? x : Math.sign(x) * (KNEE + ROOM * Math.tanh(over / ROOM));
  }
  const shaper = context.createWaveShaper();
  shaper.curve = curve;
  return shaper;
}

// The same for the page and for a render without a page's ears, which is what lets a check measure what is heard.
export function createMixer(context) {
  const rate = context.sampleRate;
  const buffers = new Map(Object.keys(SOUNDS).map((name) => {
    const samples = samplesOf(name, rate);
    const buffer = context.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    return [name, { buffer, seconds: samples.length / rate }];
  }));
  const bus = context.createGain();
  const out = ceiling(context);
  bus.connect(out);
  const voices = new Set();
  const beds = new Map();
  let pitch = pitchOf(0);
  let last = 0;

  const speedOf = ({ name, tune }) => Math.max(pitch, LEAST_PITCH[name] ?? 0) * tune;

  function chain(name, cut) {
    const source = context.createBufferSource();
    source.buffer = buffers.get(name).buffer;
    const level = context.createGain();
    const side = context.createStereoPanner();
    let end = source.connect(level);
    if (cut) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cut;
      end = end.connect(filter);
    }
    end.connect(side).connect(bus);
    return { source, level, side };
  }

  function drop(voice, when) {
    voices.delete(voice);
    voice.level.gain.setTargetAtTime(0, when, 0.004);
    voice.source.stop(when + 0.02);
  }

  return {
    out,
    get count() { return voices.size; },
    play({ name, gain = 1, pan = 0, tune = 1, after = 0, cut = 0 }, when) {
      const loud = LOUD[name] * gain;
      if (voices.size >= MOST_VOICES) {
        let least = null;
        for (const voice of voices) if (!least || voice.loud < least.loud) least = voice;
        if (least.loud >= loud) return null;
        drop(least, when);
      }
      const { source, level, side } = chain(name, cut);
      const voice = { name, tune, loud, source, level, left: buffers.get(name).seconds, wait: after };
      voice.speed = speedOf(voice);
      source.playbackRate.value = voice.speed;
      level.gain.value = loud;
      side.pan.value = Math.max(-1, Math.min(1, pan));
      source.onended = () => voices.delete(voice);
      voices.add(voice);
      source.start(when + after);
      return voice;
    },
    // Kept by how much of each sound is left, because offline nothing says when one has ended.
    frame(worldRate, when) {
      const passed = Math.max(0, when - last);
      last = when;
      for (const voice of voices) {
        const waited = Math.min(voice.wait, passed);
        voice.wait -= waited;
        voice.left -= (passed - waited) * voice.speed;
        if (voice.left <= 0) voices.delete(voice);
      }
      pitch = pitchOf(worldRate);
      for (const voice of voices) {
        voice.speed = speedOf(voice);
        voice.source.playbackRate.setTargetAtTime(voice.speed, when, 0.02);
      }
      for (const [name, bed] of beds) if (!AMBIENT.has(name)) bed.source.playbackRate.setTargetAtTime(pitch, when, 0.02);
    },
    bed(name, gain, pan, when) {
      let bed = beds.get(name);
      if (!bed) {
        if (gain <= 0) return;
        bed = chain(name, 0);
        bed.source.loop = loops(name);
        bed.source.playbackRate.value = AMBIENT.has(name) ? 1 : pitch;
        bed.level.gain.value = 0;
        bed.source.start(when);
        beds.set(name, bed);
      }
      bed.level.gain.setTargetAtTime(LOUD[name] * gain, when, 0.05);
      bed.side.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), when, 0.05);
    },
    silence() {
      for (const voice of voices) voice.source.stop();
      voices.clear();
      for (const [name, bed] of beds) {
        if (AMBIENT.has(name)) continue;
        bed.source.stop();
        beds.delete(name);
      }
    },
  };
}
