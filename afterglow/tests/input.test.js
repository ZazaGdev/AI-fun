import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInput } from '../src/play/input.js';

function setUp({ mayLock = true, command = false } = {}) {
  const heard = {};
  const listen = (name, call) => (heard[name] ??= []).push(call);
  vi.stubGlobal('window', { addEventListener: listen, focus() {}, innerWidth: 1000, innerHeight: 600 });
  vi.stubGlobal('document', { addEventListener: listen, documentElement: { addEventListener: listen } });
  const asked = { locks: 0, clicks: 0 };
  const input = createInput({ requestPointerLock: () => void asked.locks++ }, {
    mayLock: () => mayLock,
    onClick: () => {
      asked.clicks++;
      return command;
    },
    onAgain: () => false,
    onSound() {},
    onPause() {},
  });
  const fire = (name, more = {}) => {
    const event = { clientX: 500, clientY: 300, movementX: 0, movementY: 0, prevented: false, preventDefault() { this.prevented = true; }, ...more };
    heard[name]?.forEach((call) => call(event));
    return event;
  };
  return { input, fire, asked };
}

afterEach(() => vi.unstubAllGlobals());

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
