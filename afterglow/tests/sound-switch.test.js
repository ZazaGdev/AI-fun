import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSound } from '../src/sound/sound.js';

const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; } });

class Node {
  constructor(context) {
    this.context = context;
    for (const name of ['gain', 'pan', 'frequency', 'playbackRate']) this[name] = param();
  }
  connect(to) { return to; }
  start() { this.context.started.push(this); }
  stop() { this.stopped = true; this.onended?.(); }
}

function setUp({ stored = null, locked = false } = {}) {
  const heard = {};
  const kept = { value: stored };
  const contexts = [];
  vi.stubGlobal('document', { hidden: false, addEventListener: (name, call) => (heard[name] ??= []).push(call) });
  vi.stubGlobal('localStorage', locked
    ? { getItem() { throw new Error('locked'); }, setItem() { throw new Error('locked'); } }
    : { getItem: () => kept.value, setItem: (_, value) => { kept.value = value; } });
  vi.stubGlobal('AudioContext', class {
    constructor() {
      Object.assign(this, { state: 'suspended', currentTime: 0, sampleRate: 8000, destination: {}, started: [] });
      contexts.push(this);
      for (const name of ['Gain', 'StereoPanner', 'BufferSource', 'BiquadFilter', 'WaveShaper']) this[`create${name}`] = () => new Node(this);
    }
    createBuffer() { return { copyToChannel() {} }; }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() { this.state = 'closed'; }
  });
  const sound = createSound();
  const run = async (ms, { pictures = true, mayPlay = true } = {}) => {
    for (let at = 0; at < ms; at += 50) {
      await vi.advanceTimersByTimeAsync(50);
      if (pictures) sound.frame(1, mayPlay);
    }
  };
  const fire = (name) => heard[name]?.forEach((call) => call());
  return { sound, run, fire, contexts, kept };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function playing(options) {
  const all = setUp(options);
  all.sound.click();
  await all.run(400);
  expect(all.contexts[0].state).toBe('running');
  return all;
}

describe('the switch of the sound', () => {
  it('makes no AudioContext before the first click, whatever keys are pressed', async () => {
    const { sound, run, contexts } = setUp();
    await run(500);
    sound.toggle();
    sound.toggle();
    expect(contexts).toHaveLength(0);
  });

  it('is off after M and on after M again, with one context, and remembers it', async () => {
    const { sound, run, contexts, kept } = await playing();
    sound.toggle();
    await run(400);
    expect([contexts[0].state, kept.value]).toEqual(['suspended', 'off']);
    sound.toggle();
    await run(400);
    expect([contexts[0].state, kept.value, contexts.length]).toEqual(['running', 'on', 1]);
  });

  it('pressed before the first click turns the shown sound off, and the click keeps it off', async () => {
    const { sound, run, contexts } = setUp();
    sound.toggle();
    sound.click();
    await run(400);
    expect([sound.on, contexts.length]).toEqual([false, 0]);
    sound.toggle();
    await run(400);
    expect(contexts[0].state).toBe('running');
  });

  it('works where storage throws, as in a locked frame', async () => {
    const { sound, run, contexts } = await playing({ locked: true });
    sound.toggle();
    await run(400);
    expect(contexts[0].state).toBe('suspended');
  });
});

describe('the pitch', () => {
  it('follows the rate of time, but being hit stays high enough to be heard as a hit', async () => {
    const { sound, contexts } = await playing();
    sound.play({ name: 'shot' });
    sound.play({ name: 'hit' });
    sound.frame(0.03, true);
    const [shot, hit] = contexts[0].started.slice(-2).map((node) => node.playbackRate.value);
    expect(shot).toBeLessThan(0.5);
    expect(hit).toBe(0.8);
  });
});

describe('what stops the sound', () => {
  it('is a pause', async () => {
    const { run, contexts } = await playing();
    await run(400, { mayPlay: false });
    expect(contexts[0].state).toBe('suspended');
    await run(400);
    expect(contexts[0].state).toBe('running');
  });

  it('is a hidden tab, at once and without another picture', async () => {
    const { run, fire, contexts } = await playing();
    document.hidden = true;
    fire('visibilitychange');
    await run(50, { pictures: false });
    expect(contexts[0].state).toBe('suspended');
  });

  it('is one second without a picture', async () => {
    const { run, contexts } = await playing();
    await run(700, { pictures: false });
    expect(contexts[0].state).toBe('running');
    await run(800, { pictures: false });
    expect(contexts[0].state).toBe('suspended');
    await run(400);
    expect(contexts[0].state).toBe('running');
  });

  it('is a restart for every single sound', async () => {
    const { sound, contexts } = await playing();
    sound.play({ name: 'shot' });
    expect(sound.voices).toBe(1);
    sound.restart();
    expect(sound.voices).toBe(0);
    expect(contexts[0].started.filter((node) => node.stopped)).toHaveLength(1);
  });
});
