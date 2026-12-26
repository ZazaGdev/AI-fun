import { pointFrom } from './look.js';

export function createKeys(clock, mouse, sound) {
  const line = document.getElementById('hint');
  addEventListener('keydown', (event) => {
    if (event.code === 'KeyP') clock.paused = !clock.paused;
    if (event.code === 'KeyM' && !event.repeat) sound.toggle();
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) clock.press({ ...mouse.pointer });
    }
  });
  addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // Taken from the click itself, as the pointer may have jumped there without a move.
    mouse.point(pointFrom(event));
    clock.press({ ...mouse.pointer });
  });
  return {
    hint(shown) {
      line.classList.toggle('shown', shown);
    },
  };
}
