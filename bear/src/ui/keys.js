import { pointFrom } from './look.js';

export function createKeys(clock, mouse, sound) {
  const line = document.getElementById('hint');
  addEventListener('keydown', (event) => {
    if (event.code === 'KeyP' && !event.repeat) clock.paused = !clock.paused;
    if (event.code === 'KeyM' && !event.repeat) sound.toggle();
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat && !clock.paused) clock.press({ ...mouse.pointer }, true);
    }
  });
  addEventListener('pointerdown', (event) => {
    // A press kept through the pause would bite as soon as the day goes on.
    if (event.button !== 0 || clock.paused) return;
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
