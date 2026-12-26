import { craterAt } from '../blast/crater.js';
import { createJob, groundFor } from '../blast/earth-path.js';
import { makeSlots } from '../field/heaps.js';
import { createView } from '../picture/camera.js';
import { createStage } from '../play/stage.js';
import { askedOf, meadowShares } from './blasts.js';
import { createCues } from './cues.js';
import { createMixer, listenerOf } from './mixer.js';
import { landingsOf } from './rain.js';

const RATE = 48000;
const STEP = 1 / 60;
const whole = () => 1;

// Worked out anew, because the page reads them from the meshes of the flying earth and an offline render has none.
function landingsFrom(stage, camera) {
  return (index, blast) => {
    const { board, moves, jolts, blasts } = stage;
    const ground = groundFor({
      closed: (square) => !board.isOpen(square) && !moves.has(square) && !jolts.has(square),
      slots: [...moves.values()].map((move) => move.slot),
      moved: [...jolts.values()],
      lift: (x, z, time) => craterAt(x, z, blasts, time, whole),
    });
    const job = createJob({ seed: board.seed, blast, index, ground, eye: camera.position });
    job.step(Infinity);
    return landingsOf(job, 0);
  };
}

// Offline, because nobody hears a headless page: the game's own cues and mixer, read sample by sample.
// `script` is a list of [seconds, 'open' | 'flag' | 'again' | 'restart', square]. `bed` off leaves only the events, and
// `without` names kinds of them to leave out as well. `from` is the game's clock at the start, so that a film hears the gusts it shows.
export async function renderSound({ buffers, script, seconds, seed, zoom = 0, bed = true, without = [], from = 0 }) {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const mixer = createMixer({ context, buffers });
  const stage = createStage({ slots: makeSlots(), seed });
  stage.pass(from);
  const view = createView(1920, 1080);
  view.set({ zoom });
  const listener = listenerOf(view.camera);
  const cues = createCues({ landings: landingsFrom(stage, view.camera) });
  const todo = [...script].sort((a, b) => a[0] - b[0]);
  const blasts = [];
  let most = 0;
  let started = 0;
  let asked = 0;
  for (let t = 0; t < seconds; t += STEP) {
    while (todo.length && todo[0][0] <= t) {
      const [, what, square] = todo.shift();
      if (what === 'again' || what === 'restart') {
        stage.restart(seed + 1);
        if (what === 'again') stage.ring();
      } else stage[what](square);
    }
    stage.pass(STEP);
    const { hush, cues: due } = cues.take(stage);
    if (hush) mixer.hush(t);
    for (const cue of due.filter((one) => !without.includes(one.kind)).sort((a, b) => b.gain - a.gain)) {
      const made = mixer.play(cue, t + Math.max(0, cue.at - stage.now), listener);
      if (cue.kind === 'rain') continue;
      asked++;
      if (made) started++;
      if (cue.kind === 'blast') blasts.push(askedOf(cue, made, stage.now, t));
    }
    most = Math.max(most, mixer.voices(t));
    if (bed) mixer.meadow(stage.now, [...stage.flags.keys()].filter((i) => stage.board.isFlagged(i)), listener, t, meadowShares(stage.blasts, stage.now));
  }
  const buffer = await context.startRendering();
  return { left: buffer.getChannelData(0), right: buffer.getChannelData(1), most, asked, started, blasts };
}
