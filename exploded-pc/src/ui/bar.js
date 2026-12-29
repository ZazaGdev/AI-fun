const find = (id) => document.getElementById(id);

const NAMES = { closed: 'Closed', side: 'Side', apart: 'Apart', card: 'Card', block: 'Block', fan: 'Fan', back: 'Back' };

export function createBar({ canvas, views, share, view, run, labels }) {
  const bar = find('bar');
  const toggleLabels = () => {
    labels.toggle();
    find('names').setAttribute('aria-pressed', labels.on());
  };
  const hide = () => {
    bar.hidden = !bar.hidden;
    labels.hide(bar.hidden);
  };
  views.forEach((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = NAMES[name] ?? name;
    button.title = `Key ${i + 1}`;
    button.addEventListener('click', () => view(name));
    find('views').append(button);
  });
  find('play').addEventListener('click', run);
  find('names').addEventListener('click', toggleLabels);
  find('hide').addEventListener('click', hide);
  // Because a phone has no H key, only a tap can bring the bar back.
  canvas.addEventListener('click', (event) => { if (bar.hidden && event.pointerType === 'touch') hide(); });
  find('share').addEventListener('input', (event) => share(Number(event.target.value)));
  addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space' && event.target.closest?.('#bar button')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      run();
    } else if (event.code === 'KeyL') toggleLabels();
    else if (event.code === 'KeyH') hide();
    else if (views[Number(event.key) - 1]) view(views[Number(event.key) - 1]);
  });
  // A button that kept the focus would take the next Space for itself.
  bar.addEventListener('pointerup', () => setTimeout(() => document.activeElement?.blur()));
  bar.hidden = false;
  return {
    update(at, running) {
      const slider = find('share');
      if (Number(slider.value) !== at) slider.value = at;
      find('play').textContent = running ? 'Stop' : 'Play';
    },
  };
}
