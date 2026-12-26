import { createGame } from '../play/loop.js';
import { SEED } from '../sim/feel.js';
import { LEVELS } from '../sim/levels/index.js';
import { ambientOf, createCues, paceOf, stacksVoice, trainVoices } from './cues.js';
import { createMixer } from './mixer.js';

export const RENDER_RATE = 48000;
const STEP = 1 / 60;
const TAIL = 1.5;
const MOST_FRAMES = 60 * 180;
const STILL = { forward: 0, strafe: 0, yaw: 0, pitch: 0 };

// Offline, because nobody hears a headless page: the game's own cues and mixer, read sample by sample.
async function rendered(seconds, schedule) {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RENDER_RATE), RENDER_RATE);
  const mixer = createMixer(context);
  mixer.out.connect(context.destination);
  const made = schedule(mixer);
  const buffer = await context.startRendering();
  return { ...made, left: buffer.getChannelData(0), right: buffer.getChannelData(1) };
}

export const renderCues = ({ cues, seconds, pace = 1 }) => rendered(seconds, (mixer) => {
  mixer.frame(pace, 0);
  let most = 0;
  for (const [at, cue] of cues) {
    mixer.play(cue, at);
    most = Math.max(most, mixer.count);
  }
  return { most };
});

export const renderBed = ({ name, seconds, pace = 1 }) => rendered(seconds, (mixer) => {
  mixer.frame(pace, 0);
  mixer.bed(name, 1, 0, 0);
  return {};
});

function framesOf(inputs, follow, level) {
  const game = createGame(SEED, LEVELS, { from: LEVELS.indexOf(level) });
  game.begin();
  const script = (step) => inputs[Math.min(step, inputs.length - 1)];
  const cues = createCues();
  const frames = [];
  const names = {};
  let replayFrom = null;
  let left = TAIL / STEP;
  while (frames.length < MOST_FRAMES && left > 0) {
    game.frame(STEP, STILL, null, script);
    const shown = game.shown();
    const heard = cues(shown, follow(shown));
    for (const { name } of heard) names[name] = (names[name] ?? 0) + 1;
    if (game.mode === 'replay') replayFrom ??= frames.length * STEP;
    if (game.mode === 'after' || game.mode === 'dead') left--;
    frames.push({ pace: paceOf(game.mode, shown.fight), train: trainVoices(shown), stacks: stacksVoice(shown), heard });
  }
  return { frames, names, replayFrom, ended: game.mode };
}

export function renderFight({ inputs, follow, level = LEVELS[0] }) {
  const { frames, ...told } = framesOf(inputs, follow, level);
  return rendered(frames.length * STEP, (mixer) => {
    mixer.bed(ambientOf(level), 1, 0, 0);
    let most = 0;
    frames.forEach(({ pace, train, stacks, heard }, i) => {
      const at = i * STEP;
      mixer.frame(pace, at);
      for (const cue of heard) mixer.play(cue, at);
      mixer.bed('roll', train.roll.gain, train.roll.pan, at);
      mixer.bed('brake', train.brake.gain, train.brake.pan, at);
      mixer.bed('rails', stacks.gain, stacks.pan, at);
      most = Math.max(most, mixer.count);
    });
    return { ...told, most };
  });
}
