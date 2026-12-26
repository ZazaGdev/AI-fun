import { createInput } from './play/input.js';
import { createGame, PAGE } from './play/loop.js';
import { SEED } from './sim/feel.js';
import { LEVELS } from './sim/levels/index.js';
import { createPicture } from './picture/picture.js';
import { titleView } from './picture/title.js';
import { ambientOf, createCues, paceOf, stacksVoice, trainVoices } from './sound/cues.js';
import { createSound } from './sound/sound.js';
import { createCheckHook } from './check-hook.js';
import { createUi, showOnly } from './ui/ui.js';
import { NEEDS_MOUSE, NO_GRAPHICS } from './ui/words.js';
import './ui/style.css';

const canvas = document.getElementById('room');
const root = document.getElementById('ui');

function start() {
  if (!matchMedia('(any-pointer: fine)').matches) return showOnly(root, NEEDS_MOUSE);
  // For trying out: #2 begins in the second place.
  const from = /(^#|&)2($|&)/.test(location.hash) ? 1 : 0;
  let picture;
  try {
    picture = createPicture(canvas, LEVELS[from]);
  } catch {
    return showOnly(root, NO_GRAPHICS);
  }

  const game = createGame(SEED, LEVELS, { from });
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
      if (used && (was === 'replay' || was === 'after' || was === 'dead') && game.mode !== was) again();
      return used;
    },
    onAgain() {
      if (game.mode === 'start' || game.mode === 'page') return false;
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
    if (game.mode === 'start') Object.assign(shown, titleView(now / 1000, game.level));
    // Built only once the page is all white, and till then the canvas keeps the picture it had.
    const covered = game.mode === 'page' && game.paged < PAGE.up + 0.05;
    if (game.mode === 'page' && !covered) picture.build(game.level);
    cold = game.mode === 'dead' ? Math.min(1, cold + dt * 1.6) : 0;
    const aiming = game.mode === 'playing' || game.mode === 'paused';
    if (!covered) picture.render(shown, { cold, armed: aiming || game.mode === 'replay' || game.mode === 'page', warn: aiming });
    if (restarted && restarted.pictured === null) restarted.pictured = performance.now() - restarted.at;

    sound.place(ambientOf(game.level));
    sound.frame(paceOf(game.mode, shown.fight), game.mode !== 'paused' && game.mode !== 'start' && game.mode !== 'page');
    if (!covered) for (const cue of cues(shown, picture.knocks())) sound.play(cue);
    sound.train(trainVoices(shown));
    sound.stacks(stacksVoice(shown));
    ui.show(game.mode, game.score, sound.on, game.level, game.following);
    if (game.mode === 'page') ui.page(game.paged);
    ui.hand(game.mode === 'playing', shown.fight.player.held);
    if (!hook) picture.took(dt);
  }
  requestAnimationFrame(frame);
}

start();
