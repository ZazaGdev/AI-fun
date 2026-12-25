import { describe, expect, it } from 'vitest';
import { END_U, LENGTH, MOUTH, eyeAt, offWay, pointAt, sAt, uAt, wayHeight } from '../src/place/path.js';
import { groundHeight } from '../src/place/ground-height.js';
import { CYCLE, SPEED, headAt, pawAt, walked } from '../src/body/gait.js';

describe('the way', () => {
  it('is as long as fifteen seconds of walking', () => {
    let length = 0;
    for (let s = 0; s < LENGTH; s += 0.05) {
      const [a, b] = [pointAt(s), pointAt(s + 0.05)];
      length += Math.hypot(b.x - a.x, b.z - a.z);
    }
    expect(length).toBeCloseTo(LENGTH, 1);
    expect(LENGTH).toBeCloseTo(15 * SPEED, 5);
    expect(pointAt(0).x).toBeCloseTo(0, 6);
    expect(pointAt(0).z).toBeCloseTo(0, 6);
  });

  it('turns by no more than the gait can follow', () => {
    for (let s = 0; s < LENGTH; s += 0.1) {
      const turn = Math.abs(pointAt(s + 0.1).yaw - pointAt(s).yaw) / 0.1;
      expect(turn, `too sharp at ${s.toFixed(1)} m: lower bend() in path.js`).toBeLessThan(0.32);
    }
  });

  it('runs level to the clearing and then down a short bank', () => {
    expect(wayHeight(uAt(MOUTH))).toBeCloseTo(0, 1);
    expect(wayHeight(END_U)).toBeLessThan(-0.35);
    expect(sAt(uAt(7))).toBeCloseTo(7, 3);
    expect(eyeAt(5)).toBeCloseTo(0.58, 5);
    expect(eyeAt(LENGTH)).toBeCloseTo(1, 5);
  });

  it('brings the eyes to the ledge and stops them there', () => {
    expect(walked(30)).toBeCloseTo(LENGTH, 3);
    expect(headAt(19).z).toBeCloseTo(headAt(25).z, 3);
    for (let paw = 0; paw < 2; paw++) {
      const [a, b] = [pawAt(paw, 20), pawAt(paw, 26)];
      expect(Math.hypot(...a.wrist.map((v, i) => v - b.wrist[i]))).toBeLessThan(0.001);
      expect(a.planted).toBe(true);
    }
  });

  it('keeps a planted paw where it landed in the bends', () => {
    let tried = 0;
    for (let time = 3; time < 14; time += 0.05) {
      for (let paw = 0; paw < 2; paw++) {
        const now = pawAt(paw, time);
        if (!now.planted || now.since < 0.1 || now.since > 0.4) continue;
        const next = pawAt(paw, time + 0.05);
        if (next.step !== now.step || next.since > 0.46) continue;
        tried++;
        expect(Math.hypot(...next.wrist.map((v, i) => v - now.wrist[i]))).toBeLessThan(0.001);
        expect(next.yaw).toBeCloseTo(now.yaw, 6);
      }
    }
    expect(tried).toBeGreaterThan(50);
  });

  it('lands the paws beside the trail all the way', () => {
    for (let time = 2 * CYCLE; time < 13; time += CYCLE / 2) {
      for (let paw = 0; paw < 2; paw++) {
        const { wrist } = pawAt(paw, time);
        expect(offWay(wrist[0], wrist[2])).toBeLessThan(0.45);
        expect(wrist[1] - groundHeight(wrist[0], wrist[2])).toBeGreaterThan(-0.05);
      }
    }
  });
});
