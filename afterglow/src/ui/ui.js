import { PAGE } from '../play/loop.js';
import { createThrowHint } from './hint.js';
import * as words from './words.js';

const element = (tag, name, text = '') => {
  const made = document.createElement(tag);
  made.className = name;
  made.textContent = text;
  return made;
};

const screen = (name, ...inside) => {
  const made = element('section', `screen ${name}`);
  const card = element('div', 'card');
  card.append(...inside);
  made.append(card);
  return made;
};

export function createUi(root) {
  document.title = words.TITLE[0] + words.TITLE.slice(1).toLowerCase();

  const keys = element('dl', 'keys');
  for (const [key, what] of words.KEYS) keys.append(element('dt', '', key), element('dd', '', what));
  const waits = element('p', 'line');
  const start = screen('start', element('h1', '', words.TITLE), waits, element('p', 'go', words.BEGIN), keys);
  start.append(element('p', 'credit', words.CREDIT));
  const paused = screen('paused', element('h2', '', words.PAUSED), element('p', 'go', words.GO_ON));
  const dead = screen('dead', element('p', 'go', words.AGAIN_AFTER_HIT));
  const score = element('p', 'score');
  const hint = element('p', 'hint');
  const told = screen('told', score, hint);

  const dot = element('div', 'dot');
  const throwIt = element('p', 'throwit', words.THROW_IT);
  throwIt.hidden = true;
  const sound = element('p', 'sound');
  const name = element('h2', '');
  const line = element('p', 'line');
  const page = screen('page', name, line);
  root.append(start, paused, dead, told, dot, throwIt, sound, page);

  let mayThrow = createThrowHint();
  let shownMode = null;
  let shownLevel = null;
  let shownSound = null;

  return {
    // `following` is the level a click would lead to.
    show(mode, result, soundOn, level, following) {
      if (soundOn !== shownSound) {
        shownSound = soundOn;
        sound.textContent = `M  ${soundOn ? words.SOUND_ON : words.SOUND_OFF}`;
      }
      if (mode === shownMode && level === shownLevel) return;
      if (level !== shownLevel) mayThrow = createThrowHint();
      shownMode = mode;
      shownLevel = level;
      const place = words.PLACES[level.name];
      waits.textContent = place.waits;
      name.textContent = level.name;
      line.textContent = place.line;
      document.body.dataset.mode = mode;
      if (result) {
        score.textContent = words.score(result.real, result.light, place.of);
        hint.textContent = mode === 'after' ? words.PLACES[following.name].onward : words.SKIP;
      }
    },
    // By the game's own clock and not by a CSS transition, which would run on while the place is being built.
    page(seconds) {
      const { up, stays, gives } = PAGE;
      page.style.opacity = Math.min(1, seconds / up) * Math.min(1, Math.max(0, (up + stays + gives - seconds) / gives));
    },
    hand(playing, held) {
      throwIt.hidden = !mayThrow(playing, held);
    },
  };
}

export function showOnly(root, text) {
  document.body.dataset.mode = 'none';
  root.replaceChildren(element('p', 'only', text));
}
