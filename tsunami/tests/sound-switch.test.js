import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSound } from '../src/sound/sound.js';

const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; } });

class Node {
  constructor(context) {
    this.context = context;
    for (const name of ['gain', 'pan', 'frequency', 'Q', 'threshold', 'knee', 'ratio', 'attack', 'release', 'playbackRate']) this[name] = param();
  }
  connect(to) { return to; }
  disconnect() {}
  start() { if (!this.loop) this.context.once.push(this); }
  stop() { this.stopped = true; this.onended?.(); }
}

function setUp({ autoplay = false, pageWasPressed = false } = {}) {
  const heard = {};
  const add = (name, call) => (heard[name] ??= []).push(call);
  const fire = (name) => heard[name]?.forEach((call) => call({ type: name, isTrusted: true }));
  const activation = { hasBeenActive: false };
  const contexts = [];
  vi.stubGlobal('window', { parent: {}, addEventListener: add, removeEventListener() {} });
  vi.stubGlobal('document', { hidden: false, addEventListener: add, featurePolicy: { allowsFeature: () => autoplay } });
  vi.stubGlobal('navigator', { userActivation: activation });
  vi.stubGlobal('localStorage', { getItem() { throw new Error('locked'); }, setItem() { throw new Error('locked'); } });
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
  vi.stubGlobal('AudioContext', class {
    constructor() {
      Object.assign(this, { state: 'suspended', currentTime: 0, destination: {}, once: [], calls: [] });
      contexts.push(this);
      for (const name of ['Gain', 'WaveShaper', 'DynamicsCompressor', 'StereoPanner', 'BiquadFilter', 'BufferSource']) this[`create${name}`] = () => new Node(this);
    }
    addEventListener(_, call) { this.calls.push(call); }
    turn(state) {
      if (this.state === state) return;
      this.state = state;
      this.calls.forEach((call) => call());
    }
    async resume() { if (activation.hasBeenActive || (autoplay && pageWasPressed)) this.turn('running'); }
    async suspend() { this.turn('suspended'); }
    async close() { this.turn('closed'); }
    async decodeAudioData() { return {}; }
  });

  const clock = { paused: false, time: 45 };
  const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, position: { x: 90, y: 5, z: 0 } };
  const sound = createSound({ waterAt: () => null, camera, clock });
  const run = async (ms, pictures = true) => {
    for (let at = 0; at < ms; at += 50) {
      await vi.advanceTimersByTimeAsync(50);
      if (pictures) sound.update();
    }
  };
  const active = () => { activation.hasBeenActive = true; };
  const press = {
    mouse(onButton) { active(); fire('pointerdown'); fire('pointerup'); if (onButton) sound.toggle(); fire('click'); },
    // Chrome counts a finger only when it is lifted.
    touch(onButton) { fire('pointerdown'); active(); fire('pointerup'); if (onButton) sound.toggle(); fire('click'); },
    key(isM) { active(); fire('keydown'); if (isM) sound.toggle(); },
    reader() { active(); sound.toggle(); fire('click'); },
  };
  return { sound, clock, run, press, fire, contexts, plays: () => contexts[0]?.state === 'running' && sound.mixer?.output.gain.value === 1 };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function playing(options = { autoplay: true, pageWasPressed: true }) {
  const all = setUp(options);
  all.sound.load();
  await all.run(1000);
  expect(all.plays()).toBe(true);
  return all;
}

describe('the switch of the sound', () => {
  it('begins by itself where the page allows it, with one context', async () => {
    const { sound, contexts } = await playing();
    expect(sound.state).toBe('on');
    expect(contexts.length).toBe(1);
  });

  it('makes no context and says that it waits where the page refuses it', async () => {
    const { sound, run, contexts } = setUp();
    sound.load();
    await run(2000);
    expect(contexts.length).toBe(0);
    expect(sound.state).toBe('waiting');
  });

  for (const how of ['mouse', 'touch', 'key']) for (const onButton of [true, false]) {
    it(`is on after the first press by ${how}, ${onButton ? 'on the button or M' : 'elsewhere'}, and off after the next on the button`, async () => {
      const { sound, run, press, plays, contexts } = setUp();
      sound.load();
      await run(500);
      press[how](onButton);
      await run(1000);
      expect([sound.state, plays()]).toEqual(['on', true]);
      press[how](true);
      await run(1000);
      expect([sound.state, contexts[0].state]).toEqual(['off', 'suspended']);
      press[how](true);
      await run(1000);
      expect([sound.state, plays(), contexts.length]).toEqual(['on', true, 1]);
    });
  }

  it('is not turned off by a press in the moment in which the browser still refuses it', async () => {
    const { sound, run, press, plays } = setUp({ autoplay: true });
    sound.load();
    await run(200);
    expect(sound.state).toBe('on');
    press.mouse(true);
    await run(1000);
    expect([sound.state, plays()]).toEqual(['on', true]);
  });

  it('is turned off by a click without pointer events after a first press on the picture', async () => {
    const { sound, run, press } = setUp();
    sound.load();
    await run(500);
    press.mouse(false);
    await run(1000);
    press.reader();
    expect(sound.state).toBe('off');
  });
});

describe('what stops the sound', () => {
  const stops = async (all) => {
    await all.run(400);
    expect(all.contexts[0].state).toBe('suspended');
    expect(all.sound.state).toBe('on');
  };

  it('is a pause, and it goes on after it', async () => {
    const all = await playing();
    all.clock.paused = true;
    await stops(all);
    all.clock.paused = false;
    await all.run(400);
    expect(all.plays()).toBe(true);
  });

  it('is a hidden tab, at once and without another picture', async () => {
    const all = await playing();
    document.hidden = true;
    all.fire('visibilitychange');
    await all.run(200, false);
    expect(all.contexts[0].state).toBe('suspended');
    document.hidden = false;
    all.fire('visibilitychange');
    await all.run(400);
    expect(all.plays()).toBe(true);
  });

  it('is an end of the pictures in a page that is not hidden, and it comes back with them', async () => {
    const all = await playing();
    await all.run(800, false);
    expect(all.plays()).toBe(true);
    await all.run(1200, false);
    expect(all.contexts[0].state).toBe('suspended');
    await all.run(400);
    expect(all.plays()).toBe(true);
  });

  it('is a restart for every single sound, but not for the rest', async () => {
    const all = await playing();
    all.sound.broke({ kind: 'timber', how: 'collapse', at: [90, 5, 5], size: [10, 7, 10] });
    all.sound.update();
    expect(all.sound.mixer.voices).toBe(1);
    all.sound.restart();
    expect(all.contexts[0].once.every((one) => one.stopped)).toBe(true);
    expect(all.sound.mixer.voices).toBe(0);
    await all.run(400);
    expect(all.plays()).toBe(true);
  });

  it('is a file that cannot be loaded, and the button says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const all = setUp({ autoplay: true, pageWasPressed: true });
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
    all.sound.load();
    await all.run(500);
    expect([all.sound.state, all.contexts[0].state]).toEqual(['failed', 'closed']);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
