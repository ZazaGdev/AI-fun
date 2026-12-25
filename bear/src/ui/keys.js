export function createKeys(clock) {
  const line = document.getElementById('hint');
  addEventListener('keydown', (event) => {
    if (event.code === 'KeyP') clock.paused = !clock.paused;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) clock.press();
    }
  });
  addEventListener('pointerdown', (event) => {
    if (event.button === 0) clock.press();
  });
  return {
    hint(shown) {
      line.classList.toggle('shown', shown);
    },
  };
}
