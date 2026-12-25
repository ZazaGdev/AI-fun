import { TICK, createField } from './field.js';
import { createMixer, filesFor } from './mixer.js';

export const ON_BY_DEFAULT = true;

const KEY = 'tsunami-sound';
const GESTURES = ['pointerdown', 'pointerup', 'keydown'];
const FADE = 0.03;
const FIRST_FADE = 0.35;
const PATIENCE = 700;

function guarded(work) {
  try {
    return work();
  } catch {
    return null;
  }
}

export function soundWanted(store = () => localStorage) {
  const kept = guarded(() => store().getItem(KEY));
  return kept === null || kept === undefined ? ON_BY_DEFAULT : kept === 'on';
}
const keep = (on) => guarded(() => localStorage.setItem(KEY, on ? 'on' : 'off'));

const touched = () => navigator.userActivation?.hasBeenActive ?? false;
// Asked before anything is made, because Chrome writes a warning for every AudioContext it refuses.
const mayTry = () => touched() || (window !== window.parent && (guarded(() => document.featurePolicy.allowsFeature('autoplay')) ?? false));

export function createSound({ waterAt, camera, clock }) {
  const field = createField(waterAt);
  let on = soundWanted();
  let events = [];
  let context = null;
  let mixer = null;
  let files = null;
  let loaded = false;
  let failed = false;
  let refused = true;
  let waited = false;
  let playing = false;
  let fading = 0;
  let begun = false;
  let watcher = null;

  const audible = () => on && !document.hidden && !clock.paused;
  const waiting = () => on && refused && !failed;

  function quiet(error) {
    if (failed) return;
    failed = true;
    playing = false;
    guarded(() => context?.close());
    [context, mixer] = [null, null];
    for (const name of GESTURES) window.removeEventListener(name, gesture, true);
    console.warn(`The scene runs without sound: ${error?.message ?? error}. Reload the page to try again.`);
  }

  function settle() {
    if (!context || failed) return;
    clearTimeout(fading);
    playing = audible();
    if (playing) {
      context.resume().catch(() => {});
      mixer?.output.gain.setTargetAtTime(1, context.currentTime, begun ? FADE : FIRST_FADE);
      begun ||= mixer !== null;
      setTimeout(() => { if (playing && context?.state === 'suspended') refused = true; }, PATIENCE);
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
      context.addEventListener('statechange', () => { if (context?.state === 'running') refused = false; });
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

  function wake() {
    refused = false;
    if (context) settle();
    else begin();
  }

  function gesture(event) {
    if (!event.isTrusted) return;
    if (event.type !== 'pointerup') waited = waiting();
    // Kept listening, because the browser stops the sound by itself when the audio device fails or a phone call comes in.
    if (loaded && on && touched() && (!context || refused || (playing && context.state !== 'running'))) wake();
  }

  document.addEventListener('visibilitychange', settle);

  return {
    field,
    get state() { return failed ? 'failed' : !on ? 'off' : waiting() ? 'waiting' : 'on'; },
    get context() { return context; },
    get mixer() { return mixer; },
    watch(callback) { watcher = callback; },
    // Called after the first picture, because the start of the scene must not wait for sound.
    load() {
      if (typeof AudioContext === 'undefined') {
        quiet(new Error('this browser has no Web Audio'));
        return;
      }
      loaded = true;
      for (const name of GESTURES) window.addEventListener(name, gesture, true);
      refused = !mayTry();
      if (on) fetchFiles();
      if (!refused) begin();
    },
    toggle() {
      if (failed) return;
      // The press on the button has already begun the sound through `gesture`, and taken as a switch it would end it again.
      on = waited || waiting() || !on;
      waited = false;
      keep(on);
      if (on) wake();
      else settle();
    },
    broke(event) {
      if (watcher || (mixer && playing)) events.push(event);
    },
    step(time, steps) {
      if (steps % TICK || !(watcher || (mixer && playing))) return;
      watcher?.(time, events);
      field.read();
      events.push(...field.slams);
      if (!playing) events = [];
    },
    update() {
      if (context && playing !== audible()) settle();
      if (!mixer || !playing) return;
      const { elements } = camera.matrixWorld;
      const { x, y, z } = camera.position;
      const long = Math.hypot(elements[0], elements[2]) || 1;
      const water = waterAt(x, z);
      mixer.update({ field, time: clock.time, eye: [x, y, z], right: [elements[0] / long, elements[2] / long], under: water !== null && water.level > y }, events);
      events = [];
    },
    restart() {
      events = [];
      field.restart();
      mixer?.restart();
    },
  };
}
