import { samplesOf, SOUNDS } from './synth.js';

const KEY = 'afterglow-sound';
const FADE = 0.03;
// A frame scrolled out of view and a lost graphics card end the pictures without hiding the page, and the hum would go on for ever.
const STILL = 1000;
// Being hit mostly happens in standing time, where the pitch of the rate would make it a rumble.
const LEAST_PITCH = { hit: 0.8 };
const LOUD = { shot: 0.6, theirShot: 0.55, pass: 0.7, wall: 0.3, ember: 0.4, hit: 0.8 };

function guarded(work) {
  try {
    return work();
  } catch {
    return null;
  }
}

export const pitchOf = (rate) => 0.45 + 0.55 * Math.min(1, Math.max(0, rate));

export function createSound() {
  let on = guarded(() => localStorage.getItem(KEY)) !== 'off';
  let context = null;
  let master = null;
  let hum = null;
  let buffers = null;
  let clicked = false;
  let failed = false;
  let wanted = false;
  let playing = false;
  let drawn = 0;
  let fading = 0;
  let pitch = pitchOf(0);
  const voices = new Map();

  const audible = () => on && wanted && !document.hidden && performance.now() - drawn < STILL;

  function quiet(error) {
    failed = true;
    playing = false;
    guarded(() => context?.close());
    context = null;
    console.warn(`Afterglow runs without sound: ${error?.message ?? error}. Reload the page to try again.`);
  }

  function settle() {
    if (!context) return;
    playing = audible();
    clearTimeout(fading);
    if (playing) {
      context.resume().catch(() => {});
      master.gain.setTargetAtTime(0.8, context.currentTime, FADE);
      return;
    }
    master.gain.setTargetAtTime(0, context.currentTime, FADE);
    if (document.hidden) context.suspend().catch(() => {});
    // After the fade, because a sound cut off in the middle clicks.
    else fading = setTimeout(() => context?.suspend().catch(() => {}), FADE * 5000);
  }

  function begin() {
    if (context || failed || !on || !clicked) return;
    try {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);
      buffers = new Map(Object.keys(SOUNDS).map((name) => {
        const samples = samplesOf(name, context.sampleRate);
        const buffer = context.createBuffer(1, samples.length, context.sampleRate);
        buffer.copyToChannel(samples, 0);
        return [name, buffer];
      }));
      hum = [[52, 0.09], [78.5, 0.035], [104.7, 0.016]].map(([hz, loud]) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = hz * pitch;
        gain.gain.value = loud;
        oscillator.connect(gain).connect(master);
        oscillator.start();
        return { oscillator, hz };
      });
      settle();
    } catch (error) {
      quiet(error);
    }
  }

  function silence() {
    for (const voice of voices.keys()) guarded(() => voice.stop());
    voices.clear();
  }

  document.addEventListener('visibilitychange', settle);
  setInterval(() => { if (playing && !audible()) settle(); }, STILL / 4);

  return {
    get on() { return on; },
    get context() { return context; },
    get master() { return master; },
    get voices() { return voices.size; },
    // The first context must come from a click, otherwise the browser refuses it and says so in the console.
    click() {
      clicked = true;
      if (!context) begin();
      else if (playing && context.state !== 'running') context.resume().catch(() => {});
    },
    toggle() {
      on = !on;
      guarded(() => localStorage.setItem(KEY, on ? 'on' : 'off'));
      if (on) begin();
      settle();
    },
    frame(rate, mayPlay) {
      drawn = performance.now();
      wanted = mayPlay;
      pitch = pitchOf(rate);
      if (!context) return;
      if (playing !== audible()) settle();
      if (!playing) return;
      for (const { oscillator, hz } of hum) oscillator.frequency.setTargetAtTime(hz * pitch, context.currentTime, 0.04);
      for (const [voice, least] of voices) voice.playbackRate.setTargetAtTime(Math.max(pitch, least), context.currentTime, 0.02);
    },
    play({ name, gain = 1, pan = 0 }) {
      if (!context || !playing) return;
      const source = context.createBufferSource();
      source.buffer = buffers.get(name);
      const least = LEAST_PITCH[name] ?? 0;
      source.playbackRate.value = Math.max(pitch, least);
      const level = context.createGain();
      level.gain.value = LOUD[name] * gain;
      const side = context.createStereoPanner();
      side.pan.value = Math.max(-1, Math.min(1, pan));
      source.connect(level).connect(side).connect(master);
      source.onended = () => voices.delete(source);
      voices.set(source, least);
      source.start();
    },
    restart: silence,
  };
}
