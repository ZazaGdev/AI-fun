import { createInput } from './play/input.js';
import { createGame } from './play/loop.js';
import { SEED } from './sim/feel.js';
import { FIRST_TRAIN } from './sim/levels/first-train.js';
import { createPicture } from './picture/picture.js';
import { titleView } from './picture/title.js';
import { createCues, paceOf, trainVoices } from './sound/cues.js';
import { createSound } from './sound/sound.js';
import { createCheckHook } from './check-hook.js';
import { createUi, showOnly } from './ui/ui.js';
import { NEEDS_MOUSE, NO_GRAPHICS } from './ui/words.js';
import './ui/style.css';

const canvas = document.getElementById('room');
const root = document.getElementById('ui');

function start() {
  if (!matchMedia('(any-pointer: fine)').matches) return showOnly(root, NEEDS_MOUSE);
  let picture;
  try {
    picture = createPicture(canvas);
  } catch {
    return showOnly(root, NO_GRAPHICS);
  }

  // The picture can draw only the first train so far; the second place goes in with its look.
  const game = createGame(SEED, [FIRST_TRAIN]);
  const sound = createSound();
  const ui = createUi(root);
  const cues = createCues();
  let cold = 0;
  let last = null;
  let restarted = null;

  // A sandboxed frame without `allow-pointer-lock` answers a request for the lock with an error in the console, and no page can ask beforehand.
  // A file opened from the disk has no origin either.
  const sandboxed = window.origin === 'null' && location.protocol !== 'file:';
  const allowed = /(^|[#&])lock($|&)/.test(location.hash);

  function again() {
    input.reset();
    sound.restart();
    restarted = { at: performance.now(), pictured: null };
  }

  const input = createInput(canvas, {
    mayLock: () => !sandboxed || allowed,
    turns: () => game.mode === 'playing',
    onClick() {
      sound.click();
      const was = game.mode;
      const used = game.click();
      if (used && (was === 'replay' || was === 'after' || was === 'dead') && game.mode === 'playing') again();
      return used;
    },
    onAgain() {
      if (game.mode === 'start') return false;
      game.restart();
      again();
      return true;
    },
    onSound: () => sound.toggle(),
    onPause: () => game.pause(),
  });

  const hook = location.hash.includes('check') ? createCheckHook({ game, picture, sound, input, ui, restarted: () => restarted }) : null;

  window.addEventListener('resize', () => picture.resize());
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    if (hook?.held()) return;
    const read = input.read(Math.min(dt, 0.05), game.mode === 'playing');
    game.frame(dt, read.input, read.press, hook?.script());

    const shown = game.shown();
    if (game.mode === 'start') Object.assign(shown, titleView(now / 1000));
    cold = game.mode === 'dead' ? Math.min(1, cold + dt * 1.6) : 0;
    const aiming = game.mode === 'playing' || game.mode === 'paused';
    picture.render(shown, { cold, armed: aiming || game.mode === 'replay', warn: aiming });
    if (restarted && restarted.pictured === null) restarted.pictured = performance.now() - restarted.at;

    sound.frame(paceOf(game.mode, shown.fight), game.mode !== 'paused' && game.mode !== 'start');
    for (const cue of cues(shown, picture.knocks())) sound.play(cue);
    sound.train(trainVoices(shown));
    ui.show(game.mode, game.score, sound.on);
    ui.hand(game.mode === 'playing', shown.fight.player.held);
    if (!hook) picture.took(dt);
  }
  requestAnimationFrame(frame);
}

start();
