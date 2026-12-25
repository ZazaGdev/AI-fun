import { VIEWS } from '../camera/rise.js';
import { phaseAt } from '../event/script.js';

const find = (id) => document.getElementById(id);
const SOUND = { on: 'Sound on', off: 'Sound off', waiting: 'Sound off, press to turn on', failed: 'No sound: reload to try again' };

export function createBar({ clock, view, restart, sound }) {
  const bar = find('bar');
  const toggle = () => {
    if (clock.paused) clock.play(); else clock.pause();
  };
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
  find('hide').addEventListener('click', hide);
  find('sound').addEventListener('click', sound.toggle);
  addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space') {
      event.preventDefault();
      toggle();
    } else if (event.code === 'KeyR') restart();
    else if (event.code === 'KeyH') hide();
    else if (event.code === 'KeyM') sound.toggle();
    else {
      const id = Object.keys(VIEWS).find((name) => event.code === `Digit${VIEWS[name].key}` || event.key === VIEWS[name].key);
      if (id) view(id);
    }
  });
  bar.addEventListener('click', () => document.activeElement?.blur());
  bar.hidden = false;
  return {
    update() {
      const time = Math.max(0, clock.time);
      find('play').textContent = clock.paused ? 'Continue' : 'Pause';
      find('phase').textContent = phaseAt(time);
      if (find('sound').dataset.state !== sound.state) {
        find('sound').dataset.state = sound.state;
        find('sound-words').textContent = SOUND[sound.state];
      }
      find('clock').textContent = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    },
  };
}
