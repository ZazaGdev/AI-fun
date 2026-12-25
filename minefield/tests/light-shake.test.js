import { describe, expect, it } from 'vitest';
import { CORE_FOR, LIGHTS, LIGHT_FOR, RADIUS, WHITE_FOR, flashOf, lightsAt } from '../src/blast/flash.js';
import { blastsOf } from '../src/blast/script.js';
import { SHAKES_FOR, SHOVE, TURN, shakeAt } from '../src/blast/shake.js';

const blasts = blastsOf({ mines: [3, 11, 24, 35, 40, 47, 52, 66, 70, 79], hit: 40, seed: 7, start: 3 });
const [hit] = blasts;
const far = { target: { x: hit.x, z: hit.z }, zoom: 0, farShare: 1 };
const pictures = (from, to) => Array.from({ length: Math.ceil((to - from) * 60) }, (_, i) => from + i / 60);

describe('the flash and its light', () => {
  it('is nearly white for two pictures and gone after 0.12 s', () => {
    const shown = pictures(hit.at - 0.5, hit.at + 0.5).filter((now) => flashOf([hit], now));
    expect(shown.length).toBeGreaterThanOrEqual(7);
    expect(shown.length).toBeLessThanOrEqual(8);
    expect(pictures(hit.at, hit.at + 0.5).filter((now) => now - hit.at + 1e-6 < WHITE_FOR)).toHaveLength(2);
    expect(flashOf([hit], hit.at + CORE_FOR)).toBeNull();
    expect(RADIUS * 2).toBeLessThanOrEqual(0.6);
  });

  it('lights for 0.1 to 0.2 s at the newest blasts, never more than there are lights', () => {
    expect(LIGHT_FOR).toBeGreaterThanOrEqual(0.1);
    expect(LIGHT_FOR).toBeLessThanOrEqual(0.2);
    expect(lightsAt([hit], hit.at)[0].power).toBeGreaterThan(lightsAt([hit], hit.at + 0.1)[0].power);
    expect(lightsAt([hit], hit.at + LIGHT_FOR)).toHaveLength(0);
    for (const now of pictures(hit.at - 0.1, blasts.at(-1).at + 0.5)) {
      const lit = lightsAt(blasts, now);
      expect(lit.length).toBeLessThanOrEqual(LIGHTS);
    }
    const crowd = [0, 0.01, 0.02].map((late) => ({ ...hit, x: late, at: 1 + late }));
    expect(lightsAt(crowd, 1.03).map((one) => one.x)).toEqual([0.02, 0.01]);
  });
});

describe('the shake', () => {
  const size = (shake) => (shake ? Math.hypot(shake.right, shake.up) : 0);
  const most = (list, where) => Math.max(...pictures(list[0].at, list[0].at + SHAKES_FOR).map((now) => size(shakeAt(list, now, where))));

  it('is nothing before a blast and exactly nothing 0.5 s after it', () => {
    expect(shakeAt([], 10, far)).toBeNull();
    expect(shakeAt([hit], hit.at - 0.01, far)).toBeNull();
    expect(shakeAt([hit], hit.at + SHAKES_FOR, far)).toBeNull();
    expect(shakeAt(blasts, blasts.at(-1).at + SHAKES_FOR, far)).toBeNull();
  });

  it('keeps within 3.5 cm and 0.4 degrees, however many go off', () => {
    const crowd = Array.from({ length: 10 }, () => ({ ...hit }));
    for (const now of pictures(hit.at, hit.at + SHAKES_FOR)) {
      for (const list of [blasts, crowd]) {
        const shake = shakeAt(list, now, far);
        if (!shake) continue;
        expect(size(shake)).toBeLessThanOrEqual(SHOVE);
        expect(Math.hypot(shake.roll, shake.pitch)).toBeLessThanOrEqual(TURN);
      }
    }
    expect(most([hit], far)).toBeGreaterThan(SHOVE * 0.4);
  });

  it('is less for a later blast, further off and while zoomed in', () => {
    const later = blasts[1];
    const two = [{ ...hit, at: -10 }, later];
    expect(most([later], far)).toBeCloseTo(most([hit], far), 5);
    const late = (where) => Math.max(...pictures(later.at, later.at + SHAKES_FOR).map((now) => size(shakeAt(two, now, where))));
    expect(late(far)).toBeLessThan(most([hit], far));
    expect(late({ ...far, target: { x: later.x + 4, z: later.z } })).toBeLessThan(late({ ...far, target: later }));
    expect(most([hit], { ...far, zoom: 1, farShare: 0.11 })).toBeLessThan(most([hit], far) * 0.2);
  });
});
