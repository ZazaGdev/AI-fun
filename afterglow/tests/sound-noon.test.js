import { describe, expect, it } from 'vitest';
import { createReplay } from '../src/play/replay.js';
import { SEED } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { READING_ROOM } from '../src/sim/levels/reading-room.js';
import { ambientOf, BY_EVENT, createCues, stacksVoice, trainVoices } from '../src/sound/cues.js';
import { AMBIENT, createMixer } from '../src/sound/mixer.js';
import { createAutopilot } from './autopilot.js';

const shownOf = (fight, more = {}) => ({ fight, time: fight.time, x: fight.player.x, z: fight.player.z, yaw: 0, ...more });

function played(pilot) {
  const fight = createFight(READING_ROOM, SEED);
  const next = createAutopilot(pilot);
  const cues = createCues();
  const inputs = [];
  const heard = [...cues(shownOf(fight))];
  const rolling = [];
  while (!fight.over && inputs.length < 120 * 200) {
    const input = next(fight);
    inputs.push(input);
    fight.step(input);
    heard.push(...cues(shownOf(fight)));
    rolling.push({ since: fight.turnAt === null ? -1 : fight.time - fight.turnAt, stacks: stacksVoice(shownOf(fight)), train: trainVoices(shownOf(fight)) });
  }
  return { fight, inputs, heard, rolling };
}

let won = null;
for (let pilot = 1; pilot <= 30 && !won; pilot++) {
  const run = played(pilot);
  const of = (name) => run.heard.filter((cue) => cue.name === name).length;
  if (run.fight.over === 'won' && of('flutter') && of('rustle') && of('rest')) won = run;
}

const count = (heard, name) => heard.filter((cue) => cue.name === name).length;
const eventsOf = (type, test = () => true) => won.fight.events.filter((event) => event.type === type && test(event)).length;
const book = (event) => event.item === 'book';

describe('the sounds of the reading room', () => {
  it('gives the book, the stacks and the pages their own sounds, and none of the doors', () => {
    expect(count(won.heard, 'flutter')).toBe(eventsOf('throw', book));
    expect(count(won.heard, 'throw')).toBe(eventsOf('throw', (event) => !book(event)));
    expect(count(won.heard, 'pick')).toBe(eventsOf('take', book));
    expect(count(won.heard, 'take')).toBe(eventsOf('take', (event) => !book(event)));
    expect(count(won.heard, 'thud')).toBe(eventsOf('land', book) + eventsOf('drop', (event) => book(event) && event.bot === null && !['air', 'bot'].includes(event.kind)));
    expect(count(won.heard, 'rest')).toBe(1);
    expect(count(won.heard, 'doors')).toBe(0);
    expect(count(won.heard, 'rustle')).toBeGreaterThan(0);
  });

  it('knocks on a train level as before, also on its trolley, without pages or ticks', () => {
    const fight = createFight(FIRST_TRAIN, SEED);
    const cues = createCues();
    cues(shownOf(fight));
    fight.events.push({ type: 'end', on: 'wall', kind: 'trolley', at: [0, 1, 0], normal: [0, 0, 1] });
    expect(cues(shownOf(fight, { time: 3.5 })).map((cue) => cue.name)).toEqual(['wall']);
    expect(BY_EVENT.open({}, shownOf(fight)).name).toBe('doors');
    expect([ambientOf(FIRST_TRAIN), ambientOf(READING_ROOM)]).toEqual(['morning', 'air']);
  });

  it('ticks once at each whole second of world time, from where the clock hangs, and not while time stands', () => {
    const fight = createFight(READING_ROOM, SEED);
    const cues = createCues();
    const ticks = (time) => cues(shownOf(fight, { time })).filter((cue) => cue.name === 'tick');
    expect(ticks(0)).toEqual([]);
    expect(ticks(0.99)).toEqual([]);
    expect(ticks(1.01)).toHaveLength(1);
    expect(ticks(1.01)).toEqual([]);
    expect(ticks(1.9)).toEqual([]);
    const [near] = cues(shownOf(fight, { time: 2, z: -2, x: 0 }));
    const [far] = cues(shownOf(fight, { time: 3, z: 6, x: 0 }));
    expect(near.gain).toBeGreaterThan(far.gain);
  });

  it('rolls the stacks only while they move, softest at both ends, and never as a train', () => {
    const { glide } = READING_ROOM.turn;
    const at = (since) => won.rolling.find((each) => each.since >= since);
    expect(won.rolling.every((each) => !each.train.roll.gain && !each.train.brake.gain)).toBe(true);
    expect(won.rolling.filter((each) => each.since < 0).every((each) => !each.stacks.gain)).toBe(true);
    expect(at(glide / 2).stacks.gain).toBeGreaterThan(at(0.1).stacks.gain);
    expect(at(glide / 2).stacks.gain).toBeGreaterThan(at(glide - 0.1).stacks.gain);
    expect(at(glide + 0.05).stacks.gain).toBe(0);
    const fight = createFight(READING_ROOM, SEED);
    fight.turnAt = 0;
    expect(stacksVoice(shownOf(fight, { time: 1 })).gain).toBeGreaterThan(0);
    fight.over = 'dead';
    expect(stacksVoice(shownOf(fight, { time: 1 })).gain).toBe(0);
  });

  it('sounds in the replay as in the fight', () => {
    const replay = createReplay(won.inputs, SEED, READING_ROOM);
    const cues = createCues();
    const heard = [...cues(replay.shown())];
    while (!replay.done) {
      replay.advance(1 / 60);
      heard.push(...cues(replay.shown()));
    }
    for (const name of ['shot', 'theirShot', 'shatter', 'flutter', 'pick', 'thud', 'rest', 'rustle', 'tick']) expect(count(heard, name), name).toBe(count(won.heard, name));
  });

  it('keeps the air at its own speed and through a restart, unlike the rails', () => {
    const made = [];
    const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; } });
    const node = () => ({ gain: param(), pan: param(), frequency: param(), playbackRate: param(), connect: (to) => to, start() {}, stop() { this.stopped = true; } });
    const mixer = createMixer({
      sampleRate: 8000,
      createBuffer: () => ({ copyToChannel() {} }),
      createBufferSource: () => (made.push(node()), made.at(-1)),
      createGain: node,
      createStereoPanner: node,
      createBiquadFilter: node,
      createWaveShaper: node,
    });
    mixer.bed('air', 1, 0, 0);
    mixer.bed('rails', 1, 0, 0);
    mixer.frame(0.03, 0.1);
    mixer.silence();
    const [air, rails] = made;
    expect([air.playbackRate.value, air.stopped]).toEqual([1, undefined]);
    expect(rails.playbackRate.value).toBeLessThan(0.5);
    expect(rails.stopped).toBe(true);
    expect([...AMBIENT]).toEqual(['morning', 'air']);
  });
});
