import { describe, expect, it } from 'vitest';
import { CRATER, surfaceAt } from '../src/blast/crater.js';
import { TRAILS, drawnTrails, givenAt, paired, parcelAt, pointAt, spanOf } from '../src/blast/drawn-trails.js';
import { jetAt } from '../src/blast/jets.js';
import { clodGeometry, ejectaGeometry } from '../src/city/ejecta.js';
import { createLayout } from '../src/city/layout.js';
import { WIND } from '../src/cloud/grid.js';
import { HIT } from '../src/ground/height.js';

const buildings = createLayout();
const thrown = paired(ejectaGeometry(buildings).userData, clodGeometry(buildings).userData.heavy);
const ribbons = drawnTrails(thrown);
const of = (kind) => ribbons.filter((one) => one.kind === kind);
const steps = (from, to, many) => Array.from({ length: many + 1 }, (_, k) => from + ((to - from) * k) / many);
const byPiece = (list) => Map.groupBy(list, (one) => one.piece);
const borns = (one) => steps(one.begin, Math.min(one.lands, one.stop), 12);

describe('the dust behind what is thrown', () => {
  it('is as much as planned', () => {
    expect(of('trail').length).toBe(TRAILS.most);
    expect(byPiece(of('crumb')).size, 'TRAILS.falls, clear and apart leave too few clods to crumble').toBeGreaterThanOrEqual(20);
    expect(byPiece(of('crumb')).size).toBeLessThanOrEqual(TRAILS.crumbling);
    expect(byPiece(of('kick')).size).toBeGreaterThanOrEqual(30);
    expect(ribbons.length, 'every ribbon costs picture time, TRAILS.ribbons holds them').toBeLessThanOrEqual(TRAILS.ribbons);
    for (const [piece, kick] of byPiece(of('kick'))) {
      expect(piece.kind).not.toBe('slab');
      expect(piece.size).toBeGreaterThan(TRAILS.kickOver);
      expect(kick.length).toBeGreaterThanOrEqual(TRAILS.kicks[0]);
    }
  });

  it('lies on the path of its stone when it is born', () => {
    for (const one of ribbons) for (const born of borns(one)) {
      const path = jetAt(one, born - one.start).at;
      parcelAt(one, born, born).at.forEach((v, k) => expect(v).toBeCloseTo(path[k], 6));
    }
  });

  it('drifts with the wind', () => {
    for (const one of ribbons) {
      const born = (one.begin + Math.min(one.lands, one.stop)) / 2;
      const { at } = parcelAt(one, born, born + 3);
      const path = jetAt(one, born - one.start).at;
      expect(at[0] - path[0]).toBeCloseTo(WIND[0] * 2.5, 6);
      expect(at[2] - path[2]).toBeCloseTo(WIND[2] * 2.5, 6);
    }
  });

  it('never sinks faster than 1 m/s and never goes under the ground', () => {
    for (const one of ribbons) for (const born of borns(one)) {
      let last = null;
      for (const since of steps(born, born + one.thin, 20)) {
        const { at } = parcelAt(one, born, since);
        if (last) expect((last.y - at[1]) / (since - last.since), 'lower TRAILS.sink').toBeLessThanOrEqual(1);
        // The parcel rides over a straight line between the ground at both ends of the flight, so the ground between may stand a little over it.
        // Inside the crater the wind can carry it into the rising wall, where the cloud hides it.
        if (Math.hypot(at[0] - HIT.x, at[2] - HIT.z) > CRATER.reach) expect(at[1] - surfaceAt(at[0], at[2], 60), `a ${one.kind} goes under the ground: raise its floor in parcelAt`).toBeGreaterThan(-1);
        last = { y: at[1], since };
      }
    }
  });

  it('is given off by a stone only until it has shed its loose earth', () => {
    for (const one of of('trail')) {
      expect(one.stop - one.start).toBeGreaterThanOrEqual(TRAILS.gives[0]);
      expect(one.stop - one.start).toBeLessThanOrEqual(TRAILS.gives[1]);
    }
    for (const one of ribbons) {
      expect(givenAt(one, one.stop + 0.01)).toBe(0);
      for (const since of steps(0, 25, 100)) {
        const span = spanOf(one, since);
        if (!span) continue;
        expect(span.head).toBeLessThanOrEqual(one.stop);
        expect(span.tail).toBeGreaterThanOrEqual(one.begin);
        expect(pointAt(one, 0, since).age).toBeGreaterThanOrEqual(since - one.stop - 1e-9);
      }
    }
  });

  it('breaks into short stretches with long gaps on the way down', () => {
    for (const stretches of byPiece(of('crumb')).values()) {
      stretches.forEach((one, k) => {
        expect(one.stop - one.begin).toBeLessThanOrEqual(TRAILS.stretch[1]);
        if (k) expect(one.begin - stretches[k - 1].stop).toBeGreaterThanOrEqual(TRAILS.gap[0] - 1e-9);
      });
    }
  });

  it('that is kicked up where a stone lands is soon gone', () => {
    for (const one of of('kick')) {
      expect(spanOf(one, one.start + 0.2)).not.toBeNull();
      expect(spanOf(one, one.start + 2.5), 'shorten TRAILS.kickThin or the hop in kickOf').toBeNull();
    }
  });

  it('is the same in every run', () => {
    expect(drawnTrails(thrown)).toEqual(ribbons);
  });
});
