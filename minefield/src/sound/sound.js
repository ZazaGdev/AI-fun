import { isKey } from '../ui/keys.js';
import { askedOf, meadowShares } from './blasts.js';
import { createCues } from './cues.js';
import { FILES } from './files.js';
import { createMixer, listenerOf } from './mixer.js';

const KEY = 'minefield-sound';
const GESTURES = ['pointerdown', 'pointerup', 'keydown'];
const FADE = 0.03;
// A frame scrolled out of view and a lost graphics card end the pictures without hiding the page, and the meadow would go on for ever.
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

export function createSound({ camera, landings }) {
  const cues = createCues({ landings });
  let asked = [];
  let landed = 0;
  let on = soundWanted();
  let buffers = null;
  let context = null;
  let mixer = null;
  let failed = false;
  let playing = false;
  let fading = 0;
  let drawn = 0;
  // Not navigator.userActivation, which a script's evaluate sets too, so that the checks could not see the page wait for a click.
  let pressed = false;

  const audible = () => on && !document.hidden && performance.now() - drawn < STILL;

  function quiet(error) {
    if (failed) return;
    failed = true;
    playing = false;
    guarded(() => context?.close());
    [context, mixer] = [null, null];
    console.warn(`The game runs without sound: ${error?.message ?? error}. Reload the page to try again.`);
  }

  function settle() {
    if (!mixer) return;
    clearTimeout(fading);
    playing = audible();
    if (playing) {
      context.resume().catch(() => {});
      mixer.master.gain.setTargetAtTime(1, context.currentTime, FADE);
      return;
    }
    mixer.master.gain.setTargetAtTime(0, context.currentTime, FADE);
    // After the fade, because a sound cut off in the middle clicks.
    fading = setTimeout(() => context?.suspend().catch(() => {}), FADE * 5000);
  }

  // Made inside the press itself, because the browser lets a page make a sound only then.
  function wake() {
    if (failed || !on || !buffers) return;
    if (!context) {
      if (!pressed) return;
      try {
        context = new AudioContext();
        mixer = createMixer({ context, buffers });
        mixer.master.gain.value = 0;
      } catch (error) {
        quiet(error);
        return;
      }
    }
    settle();
  }

  // Decoded without an AudioContext, so that the first click has its sounds at once and no warning is written before it.
  async function decode() {
    const decoder = new OfflineAudioContext(1, 1, 48000);
    buffers = new Map(await Promise.all(FILES.map(async ([name, url]) => {
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`${name} answered ${answer.status}`);
      return [name, await decoder.decodeAudioData(await answer.arrayBuffer())];
    })));
    wake();
  }

  return {
    // Called after the first picture, because the start of the game must not wait for sound.
    load() {
      drawn = performance.now();
      if (typeof AudioContext === 'undefined') {
        quiet(new Error('this browser has no Web Audio'));
        return;
      }
      decode().catch(quiet);
      document.addEventListener('visibilitychange', settle);
      setInterval(() => { if (playing && !audible()) settle(); }, STILL / 4);
      // Kept listening, because the browser stops the sound by itself when the audio device changes.
      for (const name of GESTURES) {
        window.addEventListener(name, (event) => {
          if (!event.isTrusted) return;
          pressed = true;
          // M is left to toggle(), or the same press would start the sound and switch it off.
          if (!isKey(event, 'm')) wake();
        }, true);
      }
    },
    toggle() {
      on = !on;
      keep(on);
      if (on) wake();
      else settle();
    },
    update(stage) {
      drawn = performance.now();
      if (mixer && playing !== audible()) settle();
      const { hush, cues: due } = cues.take(stage);
      if (!mixer || !playing) return;
      const listener = listenerOf(camera);
      const when = context.currentTime;
      if (hush) {
        mixer.hush(when);
        [asked, landed] = [[], 0];
      }
      for (const cue of due.sort((a, b) => b.gain - a.gain)) {
        const made = mixer.play(cue, when + Math.max(0, cue.at - stage.now), listener);
        if (cue.kind === 'blast') asked = [...asked.slice(-19), askedOf(cue, made, stage.now, when)];
        if (cue.kind === 'rain') landed += cue.bin.count;
      }
      mixer.meadow(stage.now, stage.board.state === 'lost' ? [] : [...stage.flags.keys()].filter((square) => stage.board.isFlagged(square)), listener, when, meadowShares(stage.blasts, stage.now));
    },
    get buffers() { return buffers; },
    report: () => ({ on, failed, ready: buffers !== null, context: context?.state ?? null, playing, voices: mixer?.voices() ?? 0, sounding: mixer?.sounding() ?? 0, blasts: asked, landed }),
    tap() {
      if (!mixer) return null;
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      mixer.master.connect(analyser);
      return analyser;
    },
  };
}
