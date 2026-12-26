import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInput } from '../src/play/input.js';

function setUp({ mayLock = true, command = false, refuses = null } = {}) {
  const heard = {};
  const listen = (name, call) => (heard[name] ??= []).push(call);
  vi.stubGlobal('window', { addEventListener: listen, focus() {}, innerWidth: 1000, innerHeight: 600 });
  const page = { addEventListener: listen, documentElement: { addEventListener: listen }, pointerLockElement: null };
  vi.stubGlobal('document', page);
  const asked = { locks: 0, clicks: 0 };
  let pauses = 0;
  const surface = {
    requestPointerLock() {
      asked.locks++;
      if (refuses === 'by throwing') throw new Error('refused');
      return refuses ? Promise.reject(new Error('refused')) : undefined;
    },
  };
  const input = createInput(surface, {
    mayLock: () => mayLock,
    onClick: () => {
      asked.clicks++;
      return command;
    },
    onAgain: () => false,
    onSound() {},
    onPause: () => void pauses++,
  });
  const fire = (name, more = {}) => {
    const event = { clientX: 500, clientY: 300, movementX: 0, movementY: 0, prevented: false, preventDefault() { this.prevented = true; }, ...more };
    heard[name]?.forEach((call) => call(event));
    return event;
  };
  const hold = (locked) => {
    page.pointerLockElement = locked ? surface : null;
    fire('pointerlockchange');
  };
  return { input, fire, asked, hold, paused: () => pauses };
}

afterEach(() => vi.unstubAllGlobals());

describe('a refused mouse lock', () => {
  const settled = () => new Promise((done) => setTimeout(done, 0));

  it('pauses a game that has held the lock before, and leaves one that never had it playing', async () => {
    for (const throws of [false, true]) {
      const { fire, hold, paused } = setUp({ refuses: throws ? 'by throwing' : 'by a promise' });
      fire('mousedown', { button: 0 });
      await settled();
      expect(paused(), 'a page that never had the lock plays on by its edges').toBe(0);

      hold(true);
      hold(false);
      const before = paused();
      fire('mousedown', { button: 0 });
      // Not before the click has been read, or the click would resume the game again at once.
      expect(paused()).toBe(before);
      await settled();
      expect(paused(), 'call onPause in the catch of requestPointerLock, src/play/input.js').toBe(before + 1);
    }
  });
});

describe('the right button', () => {
  it('is a throw the way the player looks, with the mouse lock and in a frame that refuses it', () => {
    for (const mayLock of [true, false]) {
      const { input, fire, asked } = setUp({ mayLock });
      fire('mousemove', { movementX: -100 });
      const event = fire('mousedown', { button: 2 });
      expect(event.prevented).toBe(true);
      const { press } = input.read(0, true);
      expect(press.throw).toBe(true);
      expect(press.yaw).toBeCloseTo(0.22, 9);
      expect(input.read(0, true).press).toBeNull();
      expect(asked).toEqual({ locks: 0, clicks: 0 });
    }
  });

  it('never opens the menu of the browser', () => {
    const { fire } = setUp();
    expect(fire('contextmenu').prevented).toBe(true);
  });

  it('leaves the left button as it was, and the middle one to the browser', () => {
    const { input, fire, asked } = setUp();
    fire('mousedown', { button: 0 });
    expect(input.read(0, true).press).toEqual({ yaw: 0, pitch: 0 });
    expect(asked).toEqual({ locks: 1, clicks: 1 });
    expect(fire('mousedown', { button: 1 }).prevented).toBe(false);
    expect(input.read(0, true).press).toBeNull();
  });
});
