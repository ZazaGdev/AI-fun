import { VIEWS } from '../camera/views.js';
import { PACES } from '../event/clock.js';
import { phaseAt } from '../event/script.js';

const find = (id) => document.getElementById(id);
const PACE_WORDS = ['Speed 1', 'Slow 1/4', 'Slow 1/16'];

export function createBar({ clock, view, restart }) {
  const bar = find('bar');
  const toggle = () => {
    if (clock.paused) clock.play(); else clock.pause();
  };
  const slower = () => clock.setPace(PACES[(PACES.indexOf(clock.pace) + 1) % PACES.length]);
  const hide = () => { bar.hidden = !bar.hidden; };
  for (const [id, { key, name }] of Object.entries(VIEWS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.title = `Key ${key}`;
    button.addEventListener('click', () => view(id));
    find('views').append(button);
  }
  find('play').addEventListener('click', toggle);
  find('restart').addEventListener('click', restart);
  find('slow').addEventListener('click', slower);
  find('hide').addEventListener('click', hide);
  addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space') {
      event.preventDefault();
      toggle();
    } else if (event.code === 'KeyR') restart();
    else if (event.code === 'KeyT') slower();
    else if (event.code === 'KeyH') hide();
    else {
      const id = Object.keys(VIEWS).find((name) => event.code === `Digit${VIEWS[name].key}` || event.key === VIEWS[name].key);
      if (id) view(id);
    }
  });
  bar.addEventListener('click', () => document.activeElement?.blur());
  bar.hidden = false;
  return {
    update() {
      const time = clock.time;
      find('play').textContent = clock.paused ? 'Continue' : 'Pause';
      find('slow').textContent = PACE_WORDS[PACES.indexOf(clock.pace)] ?? `Speed ${clock.pace.toFixed(2)}`;
      find('phase').textContent = phaseAt(time);
      find('clock').textContent = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    },
  };
}
