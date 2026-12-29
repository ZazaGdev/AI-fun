import { afterEach, describe, expect, it } from 'vitest';
import { PARTS, TOUCHING } from '../src/build/parts.js';
import { curve } from '../src/build/runs.js';
import { boxesAt, driftOf, hoseCurve, hoseShift, isTall, layout, placeOf } from '../src/motion/apart.js';
import { eyeAt, fanAngle, RUN_SECONDS, shareAt } from '../src/motion/run.js';

const PLAY = 0.5;
const MOMENTS = 240;
const ASPECTS = [16 / 9, 9 / 16];
const shares = Array.from({ length: MOMENTS + 1 }, (_, n) => n / MOMENTS);
const frames = Array.from({ length: RUN_SECONDS * 60 + 1 }, (_, n) => n / 60);

const deep = (m, n) => [0, 1, 2].every((k) => Math.min(m[k + 3], n[k + 3]) - Math.max(m[k], n[k]) > PLAY);

afterEach(() => { layout.tall = false; });

describe('the taking apart', () => {
  it.each([false, true])('passes no part through another at any moment, laid out for a tall picture: %s', (tall) => {
    layout.tall = tall;
    const named = (a, b) => TOUCHING.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
    const found = new Map();
    for (const share of shares) {
      const all = boxesAt(share);
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const [a, b] = [all[i], all[j]];
          const pair = `${a.part.id} in ${b.part.id}`;
          if (found.has(pair) || named(a.part.id, b.part.id)) continue;
          if (a.boxes.some((m) => b.boxes.some((n) => deep(m, n)))) found.set(pair, `${pair} at share ${share.toFixed(3)}`);
        }
      }
    }
    expect([...found.values()], 'change the offset or the share of one of the two in src/motion/paths.js').toEqual([]);
  });

  it('starts from home and leaves no part where it was', () => {
    for (const part of PARTS) expect(placeOf(part, 0)).toEqual(part.home);
    const stayed = PARTS.filter((p) => p.id !== 'case' && placeOf(p, 1).every((v, k) => Math.abs(v - p.home[k]) < 1)).map((p) => p.id);
    expect(stayed, 'give the part a path in src/motion/paths.js').toEqual([]);
  });

  it('keeps each hose as long as it is, while the block moves against the radiator', () => {
    const home = [0, 1].map((i) => curve(hoseCurve(i, [0, 0, 0])).getLength());
    for (const length of home) expect(Math.abs(length - 445)).toBeLessThan(445 * 0.02);
    for (const share of shares) {
      for (const i of [0, 1]) {
        const length = curve(hoseCurve(i, hoseShift(share))).getLength();
        expect(Math.abs(length - home[i]), `hose ${i} at share ${share.toFixed(3)}`).toBeLessThan(home[i] * 0.02);
      }
    }
  });
});

describe('the run', () => {
  it.each(ASPECTS)('has no jump and ends on its first picture, at %f wide', (aspect) => {
    for (let n = 1; n < frames.length; n++) {
      const [a, b] = [eyeAt(frames[n - 1], aspect), eyeAt(frames[n], aspect)];
      for (const end of ['from', 'to']) expect(Math.hypot(...a[end].map((v, k) => b[end][k] - v)), `camera at ${frames[n].toFixed(2)} s`).toBeLessThan(0.6);
      expect(Math.abs(shareAt(frames[n]) - shareAt(frames[n - 1]))).toBeLessThan(0.01);
    }
    expect(eyeAt(RUN_SECONDS, aspect)).toEqual(eyeAt(0, aspect));
    expect([shareAt(0), shareAt(RUN_SECONDS), shareAt(12)]).toEqual([0, 0, 1]);
    for (const part of PARTS) expect(driftOf(part, shareAt(RUN_SECONDS), RUN_SECONDS)).toEqual(driftOf(part, shareAt(0), 0));
    for (const id of ['side-fan-1', 'rear-fan-blades']) {
      const blade = (Math.PI * 2) / 9;
      const turns = fanAngle(id, RUN_SECONDS, (9 * Math.PI) / 180, 9) / blade;
      expect(Math.abs(turns - Math.round(turns))).toBeLessThan(1e-6);
    }
  });

  it.each(ASPECTS)('never takes the camera into a part, at %f wide', (aspect) => {
    const room = 30;
    layout.tall = isTall(aspect);
    for (let n = 0; n < frames.length; n += 6) {
      const at = eyeAt(frames[n], aspect).from.map((v) => v * 100);
      const inside = boxesAt(shareAt(frames[n])).filter(({ boxes }) => boxes.some((b) => [0, 1, 2].every((k) => at[k] > b[k] - room && at[k] < b[k + 3] + room)));
      expect(inside.map((p) => p.part.id), `at ${frames[n].toFixed(2)} s`).toEqual([]);
    }
  });
});
