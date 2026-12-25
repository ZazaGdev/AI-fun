import { makeSlots } from '../field/heaps.js';
import { createView } from '../picture/camera.js';
import { createStage } from '../play/stage.js';
import { createCues } from './cues.js';
import { createMixer, listenerOf } from './mixer.js';

const RATE = 48000;
const STEP = 1 / 60;

// Offline, because nobody hears a headless page: the game's own cues and mixer, read sample by sample.
// `script` is a list of [seconds, 'open' | 'flag' | 'again', square]; `bed` off leaves only the events.
export async function renderSound({ buffers, script, seconds, seed, zoom = 0, bed = true }) {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const mixer = createMixer({ context, buffers });
  const stage = createStage({ slots: makeSlots(), seed });
  const view = createView(1920, 1080);
  view.set({ zoom });
  const listener = listenerOf(view.camera);
  const cues = createCues();
  const todo = [...script].sort((a, b) => a[0] - b[0]);
  let most = 0;
  let started = 0;
  let asked = 0;
  for (let t = 0; t < seconds; t += STEP) {
    while (todo.length && todo[0][0] <= t) {
      const [, what, square] = todo.shift();
      if (what === 'again') {
        stage.restart(seed + 1);
        stage.ring();
      } else stage[what](square);
    }
    stage.pass(STEP);
    const { hush, cues: due } = cues.take(stage);
    if (hush) mixer.hush(t);
    for (const cue of due.sort((a, b) => b.gain - a.gain)) {
      asked++;
      if (mixer.play(cue, t + Math.max(0, cue.at - stage.now), listener)) started++;
    }
    most = Math.max(most, mixer.voices(t));
    if (bed) mixer.meadow(stage.now, [...stage.flags.keys()].filter((i) => stage.board.isFlagged(i)), listener, t);
  }
  const buffer = await context.startRendering();
  return { left: buffer.getChannelData(0), right: buffer.getChannelData(1), most, asked, started };
}
