import * as words from './words.js';

const element = (tag, name, text = '') => {
  const made = document.createElement(tag);
  made.className = name;
  made.textContent = text;
  return made;
};

export function createUi(root) {
  document.title = words.TITLE[0] + words.TITLE.slice(1).toLowerCase();

  const start = element('section', 'screen start');
  const keys = element('dl', 'keys');
  for (const [key, what] of words.KEYS) keys.append(element('dt', '', key), element('dd', '', what));
  start.append(element('h1', '', words.TITLE), element('p', 'line', words.LINE), element('p', 'go', words.BEGIN), keys, element('p', 'credit', words.CREDIT));

  const paused = element('section', 'screen paused');
  paused.append(element('h2', '', words.PAUSED), element('p', 'go', words.GO_ON));

  const dead = element('section', 'screen dead');
  dead.append(element('p', 'go', words.AGAIN_AFTER_HIT));

  const told = element('section', 'screen told');
  const score = element('p', 'score');
  const hint = element('p', 'hint');
  told.append(score, hint);

  const dot = element('div', 'dot');
  const sound = element('p', 'sound');
  root.append(start, paused, dead, told, dot, sound);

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
  };
}

export function showOnly(root, text) {
  document.body.dataset.mode = 'none';
  root.replaceChildren(element('p', 'only', text));
}
