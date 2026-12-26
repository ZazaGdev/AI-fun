// The switch of the sound: it begins with the first real key or click, M turns it off and on, and it is quiet while the
// day is paused, the tab hidden or no picture drawn.
import { poseAt } from '../play/pose.js';
import { bedsOf, createCues, insideOf } from './levels.js';
import { createMixer, filesFor } from './mixer.js';

const KEY = 'bear-sound';
const GESTURES = ['pointerdown', 'pointerup', 'keydown'];
const FADE = 0.03;
// A frame scrolled out of view and a lost graphics card end the pictures without hiding the page, and the falls would go on for ever.
const STILL = 1000;

function guarded(work) {
  try {
    return work();
  } catch {
    return null;
  }
}

export function soundWanted(store = () => localStorage) {
  return guarded(() => store().getItem(KEY)) !== 'off';
}
const keep = (on) => guarded(() => localStorage.setItem(KEY, on ? 'on' : 'off'));

export function createSound({ clock }) {
  let on = soundWanted();
  let context = null;
  let mixer = null;
  let files = null;
  let loaded = false;
  let failed = false;
  let waited = false;
  let playing = false;
  let fading = 0;
  let drawn = 0;
  const cues = createCues();

  const audible = () => on && !document.hidden && !clock.paused && performance.now() - drawn < STILL;

  function quiet(error) {
    if (failed) return;
    failed = true;
    playing = false;
    guarded(() => context?.close());
    [context, mixer] = [null, null];
    for (const name of GESTURES) window.removeEventListener(name, gesture, true);
    console.warn(`The page runs without sound: ${error?.message ?? error}. Reload the page to try again.`);
  }

  function settle() {
    if (!context || failed) return;
    clearTimeout(fading);
    playing = audible();
    if (playing) {
      context.resume().catch(() => {});
      mixer?.output.gain.setTargetAtTime(1, context.currentTime, FADE);
      return;
    }
    mixer?.output.gain.setTargetAtTime(0, context.currentTime, FADE);
    // After the fade, because a sound cut off in the middle clicks.
    fading = setTimeout(() => context?.suspend().catch(() => {}), FADE * 5000);
  }

  function fetchFiles() {
    files ??= Promise.all(filesFor().map(async ([name, url]) => {
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
      return [name, await answer.arrayBuffer()];
    }));
    files.catch(quiet);
  }

  async function begin() {
    if (context || failed || !loaded || !on) return;
    fetchFiles();
    try {
      context = new AudioContext();
      settle();
      const buffers = new Map(await Promise.all((await files).map(async ([name, data]) => [name, await context.decodeAudioData(data)])));
      if (failed) return;
      files = null;
      mixer = createMixer({ context, buffers });
      mixer.output.gain.value = 0;
      settle();
    } catch (error) {
      quiet(error);
    }
  }

  // Asked before anything is made, because Chrome writes a warning for every AudioContext it refuses.
  const pressed = () => navigator.userActivation?.hasBeenActive ?? false;

  function wake() {
    if (context) settle();
    else if (pressed()) begin();
  }

  function gesture(event) {
    if (!event.isTrusted) return;
    if (event.type !== 'pointerup') waited = on && !context;
    // Kept listening, because the browser stops the sound by itself when the audio device fails.
    if (on && (!context || (playing && context.state !== 'running'))) wake();
  }

  return {
    get state() { return failed ? 'failed' : !on ? 'off' : context ? 'on' : 'waiting'; },
    get context() { return context; },
    get mixer() { return mixer; },
    // Called after the first picture, because the start of the page must not wait for sound.
    load() {
      if (typeof AudioContext === 'undefined') {
        quiet(new Error('this browser has no Web Audio'));
        return;
      }
      loaded = true;
      drawn = performance.now();
      setInterval(() => { if (playing && !audible()) settle(); }, STILL / 2);
      document.addEventListener('visibilitychange', settle);
      for (const name of GESTURES) window.addEventListener(name, gesture, true);
      if (on) fetchFiles();
      wake();
    },
    toggle() {
      if (failed) return;
      // A first press on M has already begun the sound through `gesture`, and taken as a switch it would end it again.
      on = waited || !on;
      waited = false;
      keep(on);
      if (on) wake();
      else settle();
    },
    // For each step of the day. A paused day is stepped only by runTo and the stills, which must stay silent.
    step(events, state, look) {
      if (!mixer || !playing || clock.paused) return;
      for (const cue of cues.take(state, events, poseAt(state), look)) mixer.once(cue);
    },
    update(state, pose) {
      drawn = performance.now();
      if (context && playing !== audible()) settle();
      if (mixer && playing) mixer.update(bedsOf(state, pose, cues.excited(state.time)), insideOf(pose.head.s));
    },
  };
}
