import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createShards } from '../src/picture/figures.js';
import { piecesOf } from '../src/picture/pieces.js';
import { createReplay } from '../src/play/replay.js';
import { PLAYER, SEED } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { BY_EVENT, CLATTER, createCues, HELD, paceOf, SILENT, trainVoices } from '../src/sound/cues.js';
import { createMixer, LOUD, MOST_VOICES, pitchOf } from '../src/sound/mixer.js';
import { loops, samplesOf, SOUNDS } from '../src/sound/synth.js';
import { createAutopilot } from './autopilot.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const sources = (folder) => readdirSync(new URL(folder, import.meta.url), { recursive: true }).filter((name) => name.endsWith('.js')).map((name) => read(`${folder}${name}`));

const shownOf = (fight, more = {}) => ({ fight, time: fight.time, x: fight.player.x, z: fight.player.z, yaw: 0, ...more });

function played(pilot) {
  const fight = createFight(FIRST_TRAIN, SEED);
  const next = createAutopilot(pilot);
  const cues = createCues();
  const inputs = [];
  const heard = [...cues(shownOf(fight))];
  const trains = [];
  while (!fight.over && inputs.length < 120 * 200) {
    const input = next(fight);
    inputs.push(input);
    fight.step(input);
    heard.push(...cues(shownOf(fight)));
    trains.push({ since: fight.trainAt === null ? -1 : fight.time - fight.trainAt, ...trainVoices(shownOf(fight)) });
  }
  return { fight, inputs, heard, trains };
}

const fights = [1, 2, 3, 4, 5, 6, 7, 8].map(played);
const won = fights.find((each) => each.fight.over === 'won');
const lost = fights.find((each) => each.fight.over === 'dead');
const count = (heard, name) => heard.filter((cue) => cue.name === name).length;
const eventsOf = ({ fight }, type, test = () => true) => fight.events.filter((event) => event.type === type && test(event)).length;

describe('the sounds themselves', () => {
  it('are made by code, each of them audible and within range, ending in silence or looping without a jump', () => {
    for (const name of Object.keys(SOUNDS)) {
      const samples = samplesOf(name, 8000);
      expect(Math.max(...samples.map(Math.abs)), name).toBeCloseTo(1, 5);
      expect(LOUD[name], `${name} has no level: give it one in LOUD, src/sound/mixer.js`).toBeGreaterThan(0);
      if (!loops(name)) {
        expect([Math.abs(samples[0]), Math.abs(samples[samples.length - 1])], `${name} clicks: see the ramps in samplesOf`).toEqual([0, 0]);
        continue;
      }
      let step = 0;
      for (let i = 1; i < samples.length; i++) step = Math.max(step, Math.abs(samples[i] - samples[i - 1]));
      expect(Math.abs(samples[0] - samples[samples.length - 1]), `${name} jumps where it loops: see looped() in src/sound/synth.js`).toBeLessThanOrEqual(step);
    }
  });

  it('have nothing left of the hum of light or of the embers', () => {
    expect(Object.keys(SOUNDS)).not.toContain('ember');
    for (const text of sources('../src/sound/')) expect(text, 'the hum and the embers went with the dark room').not.toMatch(/createOscillator|\bhum\b|ember/i);
  });
});

describe('which event gives which sound', () => {
  const emitted = new Set(sources('../src/sim/').flatMap((text) => [...text.matchAll(/emit\('(\w+)'/g)].map((found) => found[1])));

  it('is settled for every event of the fight: a cue, or silent on purpose', () => {
    expect(emitted.size).toBeGreaterThan(10);
    for (const type of emitted) {
      const places = [BY_EVENT, SILENT, HELD].filter((table) => type in table);
      expect(places.length, `"${type}" must be in one of BY_EVENT, SILENT or HELD in src/sound/cues.js`).toBe(1);
    }
    for (const type of Object.keys({ ...BY_EVENT, ...SILENT, ...HELD })) expect(emitted, `"${type}" is no longer an event: take it out of src/sound/cues.js`).toContain(type);
  });

  it('gives each event of a played fight its own sound', () => {
    expect(count(won.heard, 'shot')).toBe(eventsOf(won, 'shot', (event) => event.by === 'player'));
    expect(count(won.heard, 'theirShot')).toBe(eventsOf(won, 'shot', (event) => event.by !== 'player' && event.step > 0));
    expect(count(won.heard, 'shatter')).toBe(8);
    expect(count(won.heard, 'throw')).toBe(eventsOf(won, 'throw'));
    expect(count(won.heard, 'take')).toBe(eventsOf(won, 'take'));
    expect(count(won.heard, 'land')).toBe(eventsOf(won, 'land'));
    expect(count(won.heard, 'doors')).toBe(1);
    expect(count(won.heard, 'wall') + count(won.heard, 'glass')).toBeGreaterThanOrEqual(eventsOf(won, 'end', (event) => event.on === 'wall'));
    expect(count(won.heard, 'hit')).toBe(0);
    expect(count(lost.heard, 'hit')).toBe(1);
  });

  it('ticks glass, clanks a thrown gun off a wall, and says nothing for what leaves the place', () => {
    const shown = shownOf(createFight(FIRST_TRAIN, SEED));
    const at = [0, 1, 0];
    expect(BY_EVENT.end({ on: 'wall', kind: 'glass', at }, shown).name).toBe('glass');
    expect(BY_EVENT.end({ on: 'wall', kind: 'column', at }, shown).name).toBe('wall');
    expect(BY_EVENT.end({ on: 'air', at }, shown)).toBeNull();
    expect(BY_EVENT.drop({ bot: null, kind: 'column', at }, shown).name).toBe('clank');
    expect(BY_EVENT.drop({ bot: null, kind: 'glass', at }, shown).name).toBe('glass');
    expect(BY_EVENT.drop({ bot: null, kind: 'air', at }, shown)).toBeNull();
    expect(BY_EVENT.drop({ bot: 2, at }, shown)).toBeNull();
  });

  it('places a sound left and right and by its distance, their shot duller from further off', () => {
    const shown = shownOf(createFight(FIRST_TRAIN, SEED), { x: 0, z: 0, yaw: 0 });
    const from = (x, z) => BY_EVENT.shot({ by: 1, step: 5, from: [x, 1.3, z] }, shown);
    expect(from(-6, -1).pan).toBeLessThan(-0.5);
    expect(from(6, -1).pan).toBeGreaterThan(0.5);
    expect(from(0, -12).gain).toBeLessThan(from(0, -3).gain);
    expect(from(0, -12).cut).toBeLessThan(from(0, -3).cut);
  });

  it('is silent for the opening shot and whispers as that bullet goes by', () => {
    const fight = createFight(FIRST_TRAIN, SEED);
    const cues = createCues();
    expect(cues(shownOf(fight))).toEqual([]);
    const heard = [];
    for (let i = 0; i < 120 * 6 && !heard.length; i++) {
      fight.step({ forward: 0, strafe: 1, yaw: 0, pitch: 0, trigger: false });
      heard.push(...cues(shownOf(fight)).filter((cue) => cue.name === 'pass'));
    }
    expect(heard).toHaveLength(1);
  });

  it('ticks softly once when the own gun is ready again, not after the last round and not for a throw', () => {
    const fight = createFight(FIRST_TRAIN, SEED);
    const cues = createCues();
    const ticks = (steps, input = {}) => {
      let found = 0;
      for (let i = 0; i < steps; i++) {
        fight.step({ forward: 0, strafe: 0, yaw: 0, pitch: 0, trigger: false, ...(i ? {} : input) });
        found += count(cues(shownOf(fight)), 'ready');
      }
      return found;
    };
    fight.bots.forEach((bot) => Object.assign(bot, { state: 'wait', timer: 1e9 }));
    fight.bullets = [];
    expect(ticks(150, { trigger: true })).toBe(1);
    fight.player.held.rounds = 1;
    expect(ticks(150, { trigger: true })).toBe(0);
    fight.player.held = { rounds: 3 };
    ticks(1, { trigger: true });
    expect(ticks(150, { throw: true })).toBe(0);
    expect(PLAYER.reload).toBeLessThan(1);
  });

  it('thins the clatter of one fall, and each fall has its own', () => {
    const fight = createFight(FIRST_TRAIN, SEED);
    const cues = createCues();
    const knocks = [1, 2].flatMap((fall) => Array.from({ length: 60 }, (_, i) => ({ fall, time: 1 + i * 0.01, at: [0, 0, 0], wood: i % 2 === 0 })));
    const heard = cues(shownOf(fight), knocks);
    expect(heard.filter((cue) => cue.name === 'wood').length).toBeGreaterThan(0);
    expect(heard.filter((cue) => cue.name === 'china').length).toBeGreaterThan(0);
    expect(heard.length).toBeLessThanOrEqual(2 * CLATTER.most);
    expect(cues(shownOf(fight), knocks)).toEqual([]);
  });

  it('takes its knocks from where the pieces themselves strike, one for a part', () => {
    const pieces = piecesOf({ n: 0, bot: 0, x: 0, z: 0, facing: 0, at: [0, 1.3, 0], dir: [0, 0, -1], speed: 26 }, FIRST_TRAIN, createShards());
    const found = [];
    for (let time = 0; time < 4; time += 1 / 60) {
      pieces.advance(time);
      pieces.landings(time, (at, point, wood) => found.push({ at, now: time, y: point.y, wood }));
    }
    expect(found.length).toBeGreaterThan(8);
    expect(found.length).toBeLessThanOrEqual(pieces.whole.length);
    for (const each of found) expect(each.now - each.at).toBeLessThan(0.05);
    expect(found.some((each) => each.wood) && found.some((each) => !each.wood)).toBe(true);
    expect(Math.max(...found.map((each) => each.at))).toBeGreaterThan(0.2);
  });
});

describe('the replay', () => {
  it('asks for the same sounds as the fight, and sounds them at full speed', () => {
    const replay = createReplay(won.inputs, SEED, FIRST_TRAIN);
    const cues = createCues();
    const heard = [...cues(replay.shown())];
    while (!replay.done) {
      replay.advance(1 / 60);
      heard.push(...cues(replay.shown()));
    }
    for (const name of ['shot', 'theirShot', 'shatter', 'throw', 'take', 'land', 'doors']) expect(count(heard, name), name).toBe(count(won.heard, name));
    expect([paceOf('replay', { rate: 0.03 }), paceOf('after', { rate: 0.03 }), paceOf('playing', { rate: 0.03, over: 'won' })]).toEqual([1, 1, 1]);
    expect(paceOf('playing', { rate: 0.03, over: null })).toBe(0.03);
  });
});

describe('the train', () => {
  it('rolls as it comes in, brakes at the end and then stands silent', () => {
    const { trains } = won;
    const { glide } = FIRST_TRAIN.train;
    const at = (since) => trains.find((each) => each.since >= since);
    expect(trains.filter((each) => each.since < 0).every((each) => !each.roll.gain && !each.brake.gain)).toBe(true);
    expect(at(1).roll.gain).toBeGreaterThan(at(0.05).roll.gain);
    expect(at(1).roll.gain).toBeGreaterThan(at(glide - 0.1).roll.gain);
    expect(at(2).brake.gain).toBeGreaterThan(0.1);
    expect(at(0.3).brake.gain).toBe(0);
    expect(at(glide + 0.4)).toMatchObject({ roll: { gain: 0 }, brake: { gain: 0 } });
  });

  it('does not drone on in the frozen world of a death', () => {
    const fight = createFight(FIRST_TRAIN, SEED);
    fight.bots.forEach((bot) => Object.assign(bot, { state: 'wait', timer: 1e9 }));
    fight.bullets = [];
    fight.trainAt = fight.time;
    for (let i = 0; i < 120; i++) fight.step({ forward: 0, strafe: i % 80 < 40 ? 1 : -1, yaw: 0, pitch: 0, trigger: false });
    expect(trainVoices(shownOf(fight)).roll.gain).toBeGreaterThan(0);
    fight.over = 'dead';
    expect(trainVoices(shownOf(fight)).roll.gain).toBe(0);
  });
});

function fakeContext() {
  const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; } });
  const sourcesMade = [];
  const node = () => ({ gain: param(), pan: param(), frequency: param(), playbackRate: param(), connect: (to) => to, start() {}, stop() { this.stopped = true; } });
  return {
    sampleRate: 8000,
    sourcesMade,
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource: () => (sourcesMade.push(node()), sourcesMade.at(-1)),
    createGain: node,
    createStereoPanner: node,
    createBiquadFilter: node,
    createWaveShaper: node,
  };
}

describe('the mixer', () => {
  it('holds at most about 24 voices, and keeps the loud ones', () => {
    const context = fakeContext();
    const mixer = createMixer(context);
    mixer.play({ name: 'hit' }, 0);
    for (let i = 0; i < 60; i++) mixer.play({ name: 'china', gain: 0.5 }, 0);
    mixer.play({ name: 'shot' }, 0);
    expect(mixer.count).toBe(MOST_VOICES);
    expect(MOST_VOICES).toBeLessThanOrEqual(24);
    expect(context.sourcesMade[0].stopped).toBeUndefined();
    expect(context.sourcesMade.at(-1).stopped).toBeUndefined();
  });

  it('plays slow time slowly and lets a sound go when it has run out, but the morning keeps its own speed', () => {
    const context = fakeContext();
    const mixer = createMixer(context);
    mixer.bed('morning', 1, 0, 0);
    mixer.bed('roll', 1, 0, 0);
    mixer.play({ name: 'shot' }, 0);
    mixer.frame(0.03, 0.01);
    const [morning, roll, shot] = context.sourcesMade.map((source) => source.playbackRate.value);
    expect(morning).toBe(1);
    expect(roll).toBeCloseTo(pitchOf(0.03));
    expect(shot).toBeCloseTo(pitchOf(0.03));
    mixer.frame(0.03, 0.5);
    expect(mixer.count).toBe(1);
    mixer.frame(0.03, 1);
    expect(mixer.count).toBe(0);
  });
});
