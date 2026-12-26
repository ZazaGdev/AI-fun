import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCover } from '../src/ui/cover.js';

function page() {
  const classes = new Set();
  const cover = { style: {}, classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } };
  const message = { textContent: '' };
  vi.stubGlobal('document', { getElementById: (id) => (id === 'cover' ? cover : message) });
  return { message, gone: () => classes.has('gone') };
}

afterEach(() => vi.unstubAllGlobals());

describe('the cover over the loading game', () => {
  it('shows each step and lifts', async () => {
    const { message, gone } = page();
    const cover = createCover();
    await cover.say('Loading: the turf');
    expect(message.textContent).toBe('Loading: the turf');
    cover.lift();
    expect(gone()).toBe(true);
  });

  it('keeps the message of a failure whatever the loading does afterwards', async () => {
    const { message, gone } = page();
    const cover = createCover();
    cover.fail('the card stopped');
    await cover.say('Loading: the picture');
    cover.fail('a later error');
    cover.lift();
    expect(message.textContent).toBe('the card stopped');
    expect(gone()).toBe(false);
  });

  it('comes back over the game when the card is lost in play', () => {
    const { message, gone } = page();
    const cover = createCover();
    cover.lift();
    cover.fail('the card stopped');
    expect(message.textContent).toBe('the card stopped');
    expect(gone()).toBe(false);
  });
});
