import { readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blastsOf } from '../src/blast/script.js';
import { CRUMBS, CLODS, STRIDE } from '../src/blast/earth-path.js';
import { centreOf } from '../src/field/layout.js';
import { BIRDS_AFTER, DELAY_MOST, SILENT_FOR, birdCalls, blastCues, cutoffOf, delayOf, meadowShares } from '../src/sound/blasts.js';
import { AHEAD, LATE, createCues } from '../src/sound/cues.js';
import { CEILING, heard, rounded } from '../src/sound/mixer.js';
import { BIN, MOST_GRAINS, binsOf, grainsOf, landingsOf } from '../src/sound/rain.js';
import { createStage } from '../src/play/stage.js';
import { makeSlots } from '../src/field/heaps.js';

const MINES = [3, 11, 17, 29, 40, 44, 52, 66, 71, 78];
const script = (seed = 7) => blastsOf({ mines: MINES, hit: 40, seed, start: 10 });

describe('the blasts that are heard', () => {
  it('are one a mine, at its moment, and never the same recording twice in a row', () => {
    for (let seed = 1; seed < 40; seed++) {
      const blasts = script(seed);
      const cues = blastCues(blasts, seed);
      expect(cues.map((cue) => cue.at)).toEqual(blasts.map((blast) => blast.at));
      cues.slice(1).forEach((cue, i) => expect(cue.name).not.toBe(cues[i].name));
      expect(new Set(cues.map((cue) => cue.name)).size).toBe(3);
    }
  });

  it('have the hit one the loudest, even over a later one at the near side of the field', () => {
    const listener = { eye: [0, 8.3, 6.4], right: [1, 0, 0] };
    const loud = (x, z, gain) => heard([x, 0, z], listener).loud * gain;
    const cues = blastCues(script(), 7);
    expect(loud(-2.4, -2.4, cues[0].gain)).toBeGreaterThan(loud(0, 2.4, Math.max(...cues.slice(1).map((cue) => cue.gain))));
  });

  it('come later and duller from further off, by 20 ms at the most', () => {
    expect(delayOf(1)).toBe(0);
    expect(delayOf(100)).toBe(DELAY_MOST);
    expect(delayOf(11)).toBeGreaterThan(delayOf(8));
    expect(cutoffOf(13)).toBeLessThan(cutoffOf(8));
  });
});

describe('the meadow round a blast', () => {
  const blasts = script();
  const last = blasts.at(-1).at;

  it('falls silent at the first blast and stays so for three seconds after the last', () => {
    expect(meadowShares(blasts, blasts[0].at - 0.01)).toEqual({ birds: 1, insects: 1 });
    for (const now of [blasts[0].at, last, last + SILENT_FOR]) expect(meadowShares(blasts, now)).toEqual({ birds: 0, insects: 0 });
  });

  it('gets its insects over four seconds, then its birds one by one, then everything', () => {
    expect(meadowShares(blasts, last + 5).insects).toBeCloseTo(0.5);
    const calls = birdCalls(blasts, 7).map((call) => call.at);
    expect(calls[0]).toBeGreaterThanOrEqual(last + BIRDS_AFTER);
    calls.slice(1).forEach((at, i) => expect(at - calls[i]).toBeGreaterThan(1));
    expect(meadowShares(blasts, last + 60)).toEqual({ birds: 1, insects: 1 });
    expect(meadowShares([], last)).toEqual({ birds: 1, insects: 1 });
  });
});

describe('the earth that rains down', () => {
  it('reads one landing for every piece of a blast that is drawn', () => {
    const rows = { crumbs: new Float32Array(2 * CRUMBS * STRIDE), clods: new Float32Array(2 * CLODS * STRIDE) };
    rows.crumbs.set([0, 0, 0, 2, 0, 0, 0, 0, 1.5, 0, -1, 0.5, 0, 0, 0, 0, 0.01], CRUMBS * STRIDE);
    rows.clods.set([0, 0, 0, 3, 0, 0, 0, 0, 0.5, 0, 0.5, 0.25, 0, 0, 0, 0, 0], CLODS * STRIDE);
    expect(landingsOf(rows, 1)).toEqual([2.5, 1.5, -1]);
    expect(landingsOf(rows, 0)).toEqual([]);
  });

  it('counts each tenth of a second, and those that fall by a plate', () => {
    const [x, z] = centreOf(12);
    const bins = binsOf([1.01, x, z, 1.05, x + 2, z, 1.31, x, z], [12]);
    expect(bins.map(({ count, near }) => [count, near])).toEqual([[2, 1], [1, 1]]);
    expect(bins[1].at).toBeCloseTo(13 * BIN);
  });

  it('sounds with more grains when more pieces land, and ticks only by plates', () => {
    const of = (count, near) => grainsOf({ key: 40, count, near }, 7);
    expect(of(5, 0).grains.length).toBeLessThan(of(80, 0).grains.length);
    expect(of(80, 0).grains.length).toBeLessThan(of(600, 0).grains.length);
    expect(of(100000, 0).grains.length).toBe(MOST_GRAINS);
    expect(of(600, 0).ticks).toEqual([]);
    expect(of(600, 40).ticks.length).toBeGreaterThan(0);
    expect(of(600, 40)).toEqual(of(600, 40));
  });
});

describe('what a lost game asks to hear', () => {
  it('asks for each blast once, within the moment that a picture may be early or late', () => {
    const stage = createStage({ slots: makeSlots(), seed: 7 });
    stage.open(40);
    const cues = createCues();
    const mine = Array.from({ length: 81 }, (_, i) => i).find((i) => stage.board.isMine(i));
    stage.open(mine);
    const blasts = [];
    for (let t = 0; t < 14; t += 1 / 60) {
      stage.pass(1 / 60);
      for (const cue of cues.take(stage).cues) if (cue.kind === 'blast') blasts.push({ cue, now: stage.now });
    }
    expect(blasts.map(({ cue }) => cue.square).sort()).toEqual(stage.blasts.map((blast) => blast.square).sort());
    for (const { cue, now } of blasts) {
      expect(cue.at - now).toBeLessThanOrEqual(AHEAD);
      expect(now - cue.at).toBeLessThanOrEqual(LATE);
    }
  });
});

describe('the ceiling and the files', () => {
  it('leaves a quiet sound alone and holds a loud one under the ceiling', () => {
    expect(rounded(0.2)).toBe(0.2);
    for (const x of [0.5, 1, 4, -4]) expect(Math.abs(rounded(x))).toBeLessThanOrEqual(CEILING);
    expect(20 * Math.log10(CEILING)).toBeLessThan(-3);
  });

  it('are together under 1.5 MB', () => {
    const folder = new URL('../src/assets/sound/', import.meta.url);
    const bytes = readdirSync(folder).reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0);
    expect(bytes).toBeLessThan(1.5e6);
  });
});
