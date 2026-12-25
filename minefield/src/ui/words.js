export const START = ['MINEFIELD', 'Left click opens. Right click sets a flag.', 'M switches the sound.'];
const AGAIN = 'R or the bell for a new field';

export function endWords({ state, mines }, seconds, blown, going) {
  if (state === 'won') return [`Cleared in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`, AGAIN];
  if (state === 'lost' && !going) return [`${blown} of ${mines} mines went off.`, AGAIN];
  return [];
}

function block(box, name, lines) {
  const made = box.appendChild(document.createElement('div'));
  made.className = name;
  write(made, lines);
  return made;
}

function write(element, lines) {
  element.replaceChildren(...lines.map((line) => Object.assign(document.createElement('p'), { textContent: line })));
}

export function createWords(host = document.body) {
  const box = host.appendChild(Object.assign(document.createElement('div'), { id: 'words' }));
  box.setAttribute('aria-live', 'polite');
  const start = block(box, 'start', START);
  const end = block(box, 'end', []);
  let touched = false;
  let said = '';

  return {
    show() {
      box.classList.add('ready');
    },
    touch() {
      touched = true;
      start.classList.add('gone');
    },
    update({ board, seconds, blown, going }) {
      if (!touched && (board.state !== 'fresh' || board.counter !== board.mines)) this.touch();
      const lines = endWords(board, seconds, blown, going);
      const next = lines.join('\n');
      if (next === said) return;
      said = next;
      // The old line stays in the page while it fades, so that it does not vanish at a stroke.
      if (lines.length) write(end, lines);
      end.classList.toggle('shown', lines.length > 0);
    },
  };
}
