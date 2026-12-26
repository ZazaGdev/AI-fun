import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEyeDrops, dropsLeft } from '../src/picture/drops.js';
import { createScale, createTicks } from '../src/picture/scale.js';
import { createKeys } from '../src/ui/keys.js';
import { createLook } from '../src/ui/look.js';

afterEach(() => vi.unstubAllGlobals());

const DEG = 180 / Math.PI;

function listening() {
  const heard = {};
  vi.stubGlobal('addEventListener', (name, call) => (heard[name] ??= []).push(call));
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('innerHeight', 1000);
  return (name, event) => heard[name].forEach((call) => call({ preventDefault() {}, repeat: false, button: 0, clientX: 900, clientY: 500, ...event }));
}

describe('keys and mouse', () => {
  const setUp = () => {
    const fire = listening();
    vi.stubGlobal('document', { getElementById: () => null });
    const presses = [];
    const clock = { paused: false, press: (point) => presses.push(point) };
    createKeys(clock, createLook(), { toggle() {} });
    return { fire, clock, presses };
  };

  it('pass on no click and no Space while the day is paused', () => {
    const { fire, clock, presses } = setUp();
    fire('keydown', { code: 'KeyP' });
    expect(clock.paused).toBe(true);
    fire('pointerdown');
    fire('keydown', { code: 'Space' });
    expect(presses).toHaveLength(0);
    fire('keydown', { code: 'KeyP' });
    fire('pointerdown');
    fire('keydown', { code: 'Space' });
    expect(presses).toHaveLength(2);
  });

  it('take a held P for one press', () => {
    const { fire, clock } = setUp();
    fire('keydown', { code: 'KeyP' });
    fire('keydown', { code: 'KeyP', repeat: true });
    expect(clock.paused).toBe(true);
  });

  it('turn the head only softly while it is told to', () => {
    const fire = listening();
    const mouse = createLook();
    fire('pointermove');
    for (let i = 0; i < 200; i++) mouse.step(1 / 60, true);
    fire('pointermove', { clientX: 901 });
    for (let i = 0; i < 24; i++) mouse.step(1 / 60, true);
    expect(Math.abs(mouse.look.yaw) * DEG).toBeLessThan(18);
  });
});

describe('the picture scale', () => {
  it.each([130, 160, 200])('helps a card that needs %i ms for a picture', (full) => {
    vi.stubGlobal('devicePixelRatio', 1);
    let now = 0;
    const scale = createScale({}, {}, { setScale() {} });
    const tick = createTicks();
    for (let i = 0; i < 1000; i++) {
      now += full * scale.value;
      const { ms, seconds } = tick(now);
      expect(seconds).toBeLessThanOrEqual(0.1);
      scale.note(ms);
    }
    expect(scale.value, 'hand note() the uncut time of createTicks').toBe(0.6);
  });
});

describe('drops on the eye', () => {
  it('fade out before the lids move in the sunset', () => {
    expect(dropsLeft({ phase: 'fishing', phaseTime: 20 })).toBe(1);
    expect([0, 0.5, 1, 2].map((phaseTime) => dropsLeft({ phase: 'sunset', phaseTime }))).toEqual([1, 0.5, 0, 0]);
    const drops = createEyeDrops();
    drops.spawn({ time: 0, count: 9, seed: 1 }, 16 / 9);
    expect(drops.update(0.5, 0.5)).toBe(true);
    expect(drops.update(0.5, 0)).toBe(false);
  });
});
