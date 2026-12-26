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
  const start = screen('start', element('h1', '', words.TITLE), element('p', 'line', words.LINE), element('p', 'go', words.BEGIN), keys);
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
  root.append(start, paused, dead, told, dot, throwIt, sound);

  const mayThrow = createThrowHint();
  let shownMode = null;
  let shownSound = null;

  return {
    show(mode, result, soundOn) {
      if (soundOn !== shownSound) {
        shownSound = soundOn;
        sound.textContent = `M  ${soundOn ? words.SOUND_ON : words.SOUND_OFF}`;
      }
      if (mode === shownMode) return;
      shownMode = mode;
      document.body.dataset.mode = mode;
      if (result) {
        score.textContent = words.score(result.real, result.light);
        hint.textContent = mode === 'after' ? words.NEW_FIGHT : words.SKIP;
      }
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
