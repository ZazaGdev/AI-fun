import { createMixer } from './mixer.js';

const KEY = 'afterglow-sound';
const FADE = 0.03;
// A frame scrolled out of view and a lost graphics card end the pictures without hiding the page, and the morning would go on for ever.
const STILL = 1000;

function guarded(work) {
  try {
    return work();
  } catch {
    return null;
  }
}

export function createSound() {
  let on = guarded(() => localStorage.getItem(KEY)) !== 'off';
  let context = null;
  let master = null;
  let mixer = null;
  let clicked = false;
  let failed = false;
  let wanted = false;
  let playing = false;
  let drawn = 0;
  let fading = 0;
  let around = 'morning';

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
      master.gain.setTargetAtTime(1, context.currentTime, FADE);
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
      mixer = createMixer(context);
      mixer.out.connect(master);
      mixer.bed(around, 1, 0, context.currentTime);
      settle();
    } catch (error) {
      quiet(error);
    }
  }

  document.addEventListener('visibilitychange', settle);
  setInterval(() => { if (playing && !audible()) settle(); }, STILL / 4);

  return {
    get on() { return on; },
    get context() { return context; },
    get master() { return master; },
    get voices() { return mixer?.count ?? 0; },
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
      if (!context) return;
      if (playing !== audible()) settle();
      if (playing) mixer.frame(rate, context.currentTime);
    },
    play(cue) {
      if (context && playing) mixer.play(cue, context.currentTime);
    },
    place(name) {
      if (name === around) return;
      if (context) {
        mixer.bed(around, 0, 0, context.currentTime);
        mixer.bed(name, 1, 0, context.currentTime);
      }
      around = name;
    },
    stacks({ gain, pan }) {
      if (context && playing) mixer.bed('rails', gain, pan, context.currentTime);
    },
    train({ roll, brake }) {
      if (!context || !playing) return;
      mixer.bed('roll', roll.gain, roll.pan, context.currentTime);
      mixer.bed('brake', brake.gain, brake.pan, context.currentTime);
    },
    restart() {
      mixer?.silence();
    },
  };
}
