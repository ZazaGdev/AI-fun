import { inSight } from '../day/aim.js';
import { coneOf } from '../day/day.js';
import { CHOMP } from '../day/numbers.js';

export function createHud() {
  const ring = document.getElementById('ring');
  const word = document.getElementById('word');
  const belly = document.getElementById('belly');
  const count = belly.querySelector('span');
  const bar = belly.querySelector('b');
  let shownCombo = 0;

  function say(text) {
    // Each letter a little off its line, because cut letters never sit straight.
    word.replaceChildren(...[...text].map((letter, i) => {
      const one = document.createElement('span');
      one.textContent = letter === ' ' ? '\u00a0' : letter;
      one.style.transform = `translateY(${(((i * 7) % 5) - 2) * 0.35}vh) rotate(${(((i * 11) % 7) - 3) * 1.6}deg)`;
      return one;
    }));
    word.classList.remove('said');
    void word.offsetWidth;
    word.classList.add('said');
  }

  return {
    show(state, aim) {
      const fishing = state.phase === 'fishing' && aim !== null;
      ring.classList.toggle('shown', fishing && state.doing !== 'lunging' && state.doing !== 'holding');
      belly.classList.toggle('shown', fishing);
      if (!fishing) {
        shownCombo = 0;
        return;
      }
      ring.classList.toggle('near', inSight(state.things, aim.yaw, aim.pitch, coneOf(state.day), CHOMP.reach) !== null);
      count.textContent = state.caught === 1 ? '1 fish' : `${state.caught} fish`;
      bar.style.width = `${state.belly * 100}%`;
      if (state.combo >= 2 && state.combo !== shownCombo) say(`CHOMP x${state.combo}!`);
      shownCombo = state.combo;
    },
  };
}
