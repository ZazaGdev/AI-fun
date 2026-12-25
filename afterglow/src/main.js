import { createInput } from './play/input.js';
import { createGame } from './play/loop.js';
import { createPicture } from './picture/picture.js';
import { createCues } from './sound/cues.js';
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

  const game = createGame();
  const sound = createSound();
  const ui = createUi(root);
  const cues = createCues();
  let cold = 0;
  let last = null;
  let restarted = null;

  // A sandboxed frame without `allow-pointer-lock` answers a request for the lock with an error in the console, and no page can ask beforehand.
  const sandboxed = window.origin === 'null';
  const allowed = /(^|[#&])lock($|&)/.test(location.hash);

  function again() {
    input.reset();
    sound.restart();
    restarted = { at: performance.now(), pictured: null };
  }

  const input = createInput(canvas, {
    mayLock: () => !sandboxed || allowed,
    onClick() {
      sound.click();
      const was = game.mode;
      const used = game.click();
      if (used && (was === 'replay' || was === 'after' || was === 'dead') && game.mode === 'playing') again();
      return used;
    },
    onAgain() {
      if (game.mode === 'start') return;
      game.restart();
      again();
    },
    onSound: () => sound.toggle(),
    onPause: () => game.pause(),
  });

  const hook = location.hash.includes('check') ? createCheckHook({ game, picture, sound, input, restarted: () => restarted }) : null;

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
    if (game.mode === 'start') {
      // Turned aside, so that the first bullet does not hang behind the title.
      shown.yaw = 0.36 + Math.sin(now / 5200) * 0.07;
      shown.pitch = -0.05 + Math.sin(now / 7300) * 0.02;
    }
    cold = game.mode === 'dead' ? Math.min(1, cold + dt * 3) : 0;
    picture.render(shown, { cold, armed: game.mode === 'playing' || game.mode === 'paused' || game.mode === 'replay' });
    if (restarted && restarted.pictured === null) restarted.pictured = performance.now() - restarted.at;

    sound.frame(shown.fight.rate, game.mode !== 'paused' && game.mode !== 'start');
    for (const cue of cues(shown)) sound.play(cue);
    ui.show(game.mode, game.score, sound.on);
    if (!hook) picture.took(dt);
  }
  requestAnimationFrame(frame);
}

start();
