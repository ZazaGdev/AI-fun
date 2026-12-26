import { readFileSync, readdirSync, statSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDay } from '../src/day/day.js';
import { PHASES } from '../src/day/numbers.js';
import { LENGTH } from '../src/place/path.js';
import { poseAt } from '../src/play/pose.js';
import { BEDS, GROUPS, MOST, bedsOf, createCues, placed, surfaceAt } from '../src/sound/levels.js';
import { FILES, LOOPS, SPARE, rounded } from '../src/sound/mixer.js';
import { createSound, soundWanted } from '../src/sound/sound.js';
import { madeUpPlayer } from './player.js';

const FILES_AT = new URL('../src/sound/files/', import.meta.url);
const kindOf = (name) => name.replace(/-\d$/, '');

// Two days, the second up to its walk, because the snore goes on into the next morning.
function heard(seed) {
  const cues = createCues(seed);
  const log = [];
  for (const day of [1, 2]) {
    const game = createDay({ seed, day, hazards: false });
    const player = madeUpPlayer(seed);
    const done = () => (day === 1 ? game.state.phase === 'card' : game.state.phase === 'walk' && game.state.phaseTime > 3);
    while (!done()) {
      const events = game.step(player(game.state));
      const { state } = game;
      const out = cues.take(state, events, poseAt(state));
      log.push({ day, phase: state.phase, time: state.time, events: events.map((event) => ({ ...event })), out, state: { ...state } });
    }
  }
  return { cues, log };
}

const { log } = heard(3);
const inPhase = (phase, day = 1) => new Set(log.filter((one) => one.day === day && one.phase === phase).flatMap((one) => one.out.map((cue) => kindOf(cue.name))));
const after = (type, within, wanted) => {
  const i = log.findIndex((one) => one.events.some(wanted ?? ((event) => event.type === type)));
  expect(i, `the made-up day has no ${type}: take another seed`).toBeGreaterThanOrEqual(0);
  return new Set(log.slice(i).filter((one) => one.time <= log[i].time + within).flatMap((one) => one.out.map((cue) => kindOf(cue.name))));
};

describe('the single sounds of a made-up day', () => {
  it('has in every phase what belongs to it', () => {
    expect(inPhase('stretch')).toEqual(new Set(['huff', 'growl', 'yawn', 'claws', 'step']));
    expect([...inPhase('walk')]).toContain('step');
    expect([...inPhase('walk')]).toContain('wet');
    for (const kind of ['leap', 'bite', 'beat', 'shake', 'chew', 'gulp']) expect([...inPhase('fishing')]).toContain(kind);
    expect([...inPhase('sunset')]).toContain('grumble');
    expect(inPhase('home')).toEqual(new Set(['step']));
    expect(inPhase('asleep')).toEqual(new Set(['step', 'pat', 'snore']));
    expect(inPhase('waking', 2)).toEqual(new Set(['snore']));
    expect(inPhase('waking', 1).size).toBe(0);
  });

  it('answers the events of the day', () => {
    expect(after('splash', 0)).toContain('leap');
    expect(after('caught', 0)).toContain('bite');
    for (const kind of ['chew', 'gulp']) expect([...after('swallow', 0.8)]).toContain(kind);
  });

  it('answers a jaw that shut on nothing, a fish that slid, and a full belly', () => {
    const cues = createCues();
    const state = { day: 1, phase: 'fishing', phaseTime: 5, time: 40 };
    const pose = poseAt(state);
    const take = (events, time) => cues.take({ ...state, time }, events, pose).map((cue) => kindOf(cue.name));
    take([], 40);
    expect(take([{ type: 'missed', yaw: 0, pitch: -0.6 }], 40.01)).toEqual(['snap']);
    expect(take([], 40.05)).toEqual(['plop']);
    expect(take([{ type: 'slide', place: [0.2, -0.9, -1.2] }], 40.06)).toEqual(['beat']);
    expect(take([{ type: 'hazard' }], 40.07)).toEqual(['snap']);
    expect(take([{ type: 'splash', into: true, place: [0.2, -3.3, -2] }], 40.08)).toEqual(['plop']);
  });

  it('never has one sound twice in a step, nor the same step twice in a row', () => {
    for (const one of log) expect(new Set(one.out.map((cue) => cue.name)).size).toBe(one.out.length);
    for (const kind of ['step', 'wet']) {
      const row = log.flatMap((one) => one.out.filter((cue) => kindOf(cue.name) === kind).map((cue) => cue.name));
      expect(row.length).toBeGreaterThan(3);
      row.forEach((name, i) => expect(name).not.toBe(row[i - 1]));
      expect(new Set(row).size).toBeGreaterThanOrEqual(4);
    }
    expect(GROUPS.step.length).toBeGreaterThanOrEqual(4);
  });

  it('repeats nothing while the day is held', () => {
    const cues = createCues();
    const game = createDay({ seed: 3, day: 1 });
    let events = game.step({});
    while (game.state.phase !== 'stretch') events = game.step({ press: game.state.phase === 'bed' });
    const pose = poseAt(game.state);
    cues.take(game.state, events, pose);
    for (let i = 0; i < 20; i++) expect(cues.take(game.state, events, pose)).toEqual([]);
  });

  it('sets the steps on what is underfoot and the fish where they are', () => {
    expect([surfaceAt(5), surfaceAt(16), surfaceAt(LENGTH + 1)]).toEqual(['earth', 'stone', 'water']);
    expect(placed([-1, 0, -1]).pan).toBeLessThan(0);
    expect(placed([1, 0, -1]).pan).toBeGreaterThan(0);
    expect(placed([0, 0, -1]).loud).toBeGreaterThan(placed([0, 0, -4]).loud);
  });
});

describe('the loops', () => {
  const at = (phase, s, phaseTime = 1) => bedsOf({ phase, phaseTime }, { head: { s } });

  it('make the falls louder at every metre nearer the ledge', () => {
    for (let s = 1; s <= LENGTH; s += 1) {
      expect(at('walk', s).falls.gain).toBeGreaterThan(at('walk', s - 1).falls.gain);
    }
    expect(at('bed', 0).falls.gain).toBeGreaterThan(0);
    expect(at('bed', 0).falls.cutoff).toBeLessThan(at('walk', LENGTH).falls.cutoff / 4);
  });

  it('have birds by day, none after the sunset, and crickets from the way home on', () => {
    for (const phase of ['walk', 'fishing']) expect(at(phase, 12).birds.gain).toBeGreaterThan(0.1);
    expect(at('sunset', LENGTH, 3.2).birds.gain).toBe(0);
    expect(at('home', 8).birds.gain).toBe(0);
    expect(at('walk', 8).crickets.gain).toBe(0);
    expect(at('home', 8, 5).crickets.gain).toBeGreaterThan(0);
    expect(at('asleep', 0, 8).crickets.gain).toBeGreaterThan(at('home', 8, 1).crickets.gain * 0.9);
  });

  it('breathe faster after a bite, and all are there in every phase', () => {
    for (const phase of PHASES) expect(Object.keys(at(phase, 3)).sort()).toEqual([...BEDS].sort());
    expect(bedsOf({ phase: 'fishing', phaseTime: 1 }, { head: { s: 18 } }, 1).breath.pace).toBeGreaterThan(1.3);
    expect(Object.keys(MOST)).toEqual(Object.keys(LOOPS));
  });
});

function secondsOf(bytes) {
  const KBITS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  let at = 0;
  let seconds = 0;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xfe) !== 0xfa) throw new Error(`Not a frame of MPEG 1 layer 3 at byte ${at}: write the file with scripts/sound/loops.py.`);
    const rate = [44100, 48000, 32000][(bytes[at + 2] >> 2) & 3];
    at += Math.floor((144000 * KBITS[bytes[at + 2] >> 4]) / rate) + ((bytes[at + 2] >> 1) & 1);
    seconds += 1152 / rate;
  }
  return seconds;
}

describe('the sound files', () => {
  it('are all there, none is left over, and stay under 3 MB together', () => {
    const there = readdirSync(FILES_AT);
    expect(there.map((name) => name.replace('.mp3', '')).sort()).toEqual([...FILES].sort());
    expect(there.reduce((sum, name) => sum + statSync(new URL(name, FILES_AT)).size, 0)).toBeLessThan(3e6);
  });

  it('are as long as the mixer says, with the spare time round each loop', () => {
    for (const [name, { seconds }] of Object.entries(LOOPS)) {
      const over = secondsOf(readFileSync(new URL(`${name}.mp3`, FILES_AT))) - seconds - 2 * SPARE;
      expect(over >= 0 && over < 0.12, `${name} is ${over.toFixed(3)} s longer than LOOPS says: type the seconds of scripts/sound/loops.py into src/sound/mixer.js`).toBe(true);
    }
  });

  it('are each in the credits, with every recording they were cut from', () => {
    const credits = readFileSync(new URL('../docs/CREDITS.md', import.meta.url), 'utf8');
    for (const name of FILES) expect(credits, `name ${name} in the table of sounds in docs/CREDITS.md`).toContain(`\`${name}\``);
    const script = readFileSync(new URL('../scripts/sound/loops.py', import.meta.url), 'utf8');
    const used = script.slice(script.indexOf('RIVER, FALLS'), script.indexOf('def read')).match(/\b\d{6}\b/g);
    const listed = [...credits.matchAll(/sounds\/(\d{6})\//g)].map((found) => found[1]);
    expect(listed.sort()).toEqual([...used].sort());
    for (const unclear of ['675436', '488348']) expect(credits).not.toContain(unclear);
  });

  it('never leave the mixer over -1 dBFS', () => {
    for (let x = -8; x <= 8; x += 0.01) expect(Math.abs(rounded(x))).toBeLessThan(10 ** (-1 / 20));
    expect(rounded(0.3)).toBe(0.3);
  });
});

const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; } });

class Node {
  constructor(context) {
    this.context = context;
    for (const name of ['gain', 'pan', 'frequency', 'Q', 'threshold', 'knee', 'ratio', 'attack', 'release', 'playbackRate']) this[name] = param();
  }
  connect() {}
  disconnect() {}
  start() { if (!this.loop) this.context.once++; }
}

function setUp() {
  const heard = {};
  const add = (name, call) => (heard[name] ??= []).push(call);
  const fire = (name) => heard[name]?.forEach((call) => call({ type: name, isTrusted: true }));
  const activation = { hasBeenActive: false };
  const contexts = [];
  const document = { hidden: false, addEventListener: add };
  const fetched = [];
  vi.stubGlobal('window', { addEventListener: add, removeEventListener() {} });
  vi.stubGlobal('document', document);
  vi.stubGlobal('navigator', { userActivation: activation });
  vi.stubGlobal('localStorage', { kept: null, getItem() { return this.kept; }, setItem(_, value) { this.kept = value; } });
  vi.stubGlobal('fetch', async (url) => {
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  });
  vi.stubGlobal('AudioContext', class {
    constructor() {
      Object.assign(this, { state: 'suspended', currentTime: 0, sampleRate: 8000, destination: {}, once: 0 });
      contexts.push(this);
      for (const name of ['Gain', 'WaveShaper', 'DynamicsCompressor', 'StereoPanner', 'BiquadFilter', 'BufferSource', 'Convolver']) this[`create${name}`] = () => new Node(this);
    }
    createBuffer(sides, count) { return { getChannelData: () => new Float32Array(count) }; }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async decodeAudioData() { return {}; }
  });

  const clock = { paused: false };
  const sound = createSound({ clock });
  const state = { day: 1, phase: 'stretch', phaseTime: 0.7, time: 6 };
  const run = async (ms, pictures = true) => {
    for (let passed = 0; passed < ms; passed += 50) {
      await vi.advanceTimersByTimeAsync(50);
      if (pictures) sound.update(state, poseAt(state));
    }
  };
  const key = (isM = false) => {
    activation.hasBeenActive = true;
    fire('keydown');
    if (isM) sound.toggle();
  };
  const yawn = () => {
    for (let t = 0.74; t < 0.77; t += 1 / 120) sound.step([], { ...state, phaseTime: t, time: 6 + t }, { yaw: 0 });
    return contexts[0]?.once ?? 0;
  };
  const plays = () => contexts[0]?.state === 'running' && sound.mixer?.output.gain.value === 1;
  return { sound, clock, run, key, fire, contexts, fetched, document, plays, yawn };
}

describe('the switch of the sound', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const playing = async () => {
    const all = setUp();
    all.sound.load();
    all.key();
    await all.run(400);
    expect(all.plays()).toBe(true);
    return all;
  };

  it('makes and fetches nothing before it is loaded, and no context before a key, without a warning', async () => {
    const warned = vi.spyOn(console, 'warn');
    const { sound, run, contexts, fetched, yawn } = setUp();
    expect(fetched.length).toBe(0);
    sound.load();
    await run(1000);
    expect([contexts.length, fetched.length, yawn(), sound.state]).toEqual([0, FILES.length, 0, 'waiting']);
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });

  it('begins with one context at the first key, and M switches it off and on and is remembered', async () => {
    const { sound, run, key, contexts, plays } = setUp();
    sound.load();
    key(true);
    await run(400);
    expect([sound.state, plays()]).toEqual(['on', true]);
    key(true);
    await run(400);
    expect([sound.state, contexts[0].state, soundWanted()]).toEqual(['off', 'suspended', false]);
    key(true);
    await run(400);
    expect([sound.state, plays(), soundWanted(), contexts.length]).toEqual(['on', true, true, 1]);
  });

  it('is quiet while paused, hidden or not drawn, and goes on after it', async () => {
    const all = await playing();
    const stops = async (pictures = true) => {
      await all.run(1800, pictures);
      expect(all.contexts[0].state).toBe('suspended');
    };
    const goes = async () => {
      await all.run(400);
      expect(all.plays()).toBe(true);
    };
    all.clock.paused = true;
    await stops();
    all.clock.paused = false;
    await goes();
    all.document.hidden = true;
    all.fire('visibilitychange');
    await stops(false);
    all.document.hidden = false;
    await goes();
    await stops(false);
    await goes();
  });

  it('gives the sounds of a step only while it is heard', async () => {
    const all = await playing();
    all.clock.paused = true;
    expect(all.yawn()).toBe(0);
    all.clock.paused = false;
    expect(all.yawn()).toBe(1);
  });
});
