import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { followAt } from '../src/camera/flight.js';
import { VIEWS } from '../src/camera/views.js';
import { FAST_FOR, FAST_FROM, HIT_AT, HIT_POINT, LIGHT_TABLE, STEP, TOP_SPEED, distanceLeft, fireAt, headAt, lightAt, passedAt } from '../src/event/script.js';
import { headPower, piecesAt } from '../src/fall/head.js';
import { aheadOfHit } from '../src/fall/sparks.js';
import { exposureAt, flashAt } from '../src/picture/eye.js';

describe('the way', () => {
  it('joins its two speeds without a step or a kink', () => {
    const speed = (s) => (distanceLeft(s + 1e-4) - distanceLeft(s - 1e-4)) / 2e-4;
    expect(distanceLeft(FAST_FOR - 1e-9)).toBeCloseTo(FAST_FROM, 3);
    expect(distanceLeft(FAST_FOR + 1e-9)).toBeCloseTo(FAST_FROM, 3);
    expect(speed(FAST_FOR - 1e-3) / TOP_SPEED).toBeCloseTo(1, 2);
    expect(speed(FAST_FOR + 1e-3) / TOP_SPEED).toBeCloseTo(1, 4);
  });
  it('is inverted by passedAt', () => {
    for (const s of [0, 0.01, 0.5, 2, FAST_FOR, 5, 9]) expect(passedAt(distanceLeft(s))).toBeCloseTo(HIT_AT - s, 9);
  });
  it('ends on the square', () => {
    headAt(HIT_AT).forEach((v, k) => expect(v).toBeCloseTo(HIT_POINT[k], 9));
    expect(headAt(HIT_AT - 1)[1]).toBeGreaterThan(headAt(HIT_AT)[1] + 100);
  });
});

describe('the light on the town', () => {
  it('meets its table', () => {
    for (const [s, light] of LIGHT_TABLE) expect(lightAt(HIT_AT - s)).toBeCloseTo(light, 6);
  });
  it('is nothing before the first light and two seconds after the hit', () => {
    expect(lightAt(HIT_AT - 11)).toBe(0);
    expect(lightAt(HIT_AT + 2)).toBe(0);
  });
});

describe('the eye', () => {
  it('never jumps by more than a fifth in one step, but in the flare and at the hit', () => {
    for (let time = 0; time < HIT_AT + 19; time += STEP) {
      const left = HIT_AT - time;
      if ((left > 2.6 && left < 3.6) || (left < 0.05 && left > -1)) continue;
      expect(Math.abs(exposureAt(time + STEP) / exposureAt(time) - 1), `at ${time.toFixed(2)} s`).toBeLessThan(0.2);
    }
  });
  it('closes in the flare and is open again after the event', () => {
    expect(exposureAt(HIT_AT - 2.8)).toBeLessThan(0.45);
    expect(exposureAt(HIT_AT + 2.5)).toBeGreaterThan(0.9);
    expect(exposureAt(HIT_AT + 39)).toBe(1);
    expect(flashAt(HIT_AT - STEP)).toBe(0);
    expect(flashAt(HIT_AT + 2)).toBe(0);
  });
});

describe('the approach', () => {
  it('lights up after the start and is clearly coming three seconds in', () => {
    expect(headPower(0)).toBe(0);
    expect(headPower(1.2)).toBeGreaterThan(20);
    expect(headPower(3), 'the owner has to see it coming within 3 s of the start: raise LIGHT_TABLE at 5 s to go, or move HIT_AT').toBeGreaterThan(100);
  });
});

describe('the pieces', () => {
  it('break off in the flare and are all gone before the hit', () => {
    expect(piecesAt(HIT_AT - 4).every((p) => p.power === 0)).toBe(true);
    expect(piecesAt(HIT_AT - 2).some((p) => p.power > 0)).toBe(true);
    expect(piecesAt(HIT_AT - 0.2).every((p) => p.power === 0)).toBe(true);
  });
  it('fall far back along the way and do not hang beside the head', () => {
    let lit = 0;
    for (let time = HIT_AT - 3.2; time < HIT_AT; time += STEP) {
      for (const [k, { at, power }] of piecesAt(time).entries()) {
        if (!power) continue;
        lit++;
        const behind = aheadOfHit(at) - distanceLeft(HIT_AT - time);
        expect(behind, `piece ${k} at ${(HIT_AT - time).toFixed(2)} s to go`).toBeGreaterThan(-12);
      }
    }
    expect(lit).toBeGreaterThan(200);
    const first = piecesAt(HIT_AT - 2.1).slice(0, 4).map((p) => aheadOfHit(p.at) - distanceLeft(2.1));
    expect(Math.min(...first), 'raise the drag of the pieces in src/fall/head.js').toBeGreaterThan(500);
  });
});

describe('the fire at the hit', () => {
  it('blinds at first, is a small fire after a second and is gone from 3.5 s on', () => {
    expect(fireAt(HIT_AT)).toBe(120);
    expect(fireAt(HIT_AT + 0.3)).toBeCloseTo(80, 0);
    expect(fireAt(HIT_AT + 0.8), 'keep the fire at the hit short: see fireAt in src/event/script.js').toBeLessThan(16);
    expect(fireAt(HIT_AT + 0.8)).toBeGreaterThan(8);
    for (let since = 3.5; since < 12; since += STEP) expect(fireAt(HIT_AT + since)).toBe(0);
  });
});

describe('the following camera', () => {
  it('is back on the square when the stone lands, without a jump', () => {
    expect(followAt(0)).toBe(0);
    expect(followAt(HIT_AT - 4)).toBe(1);
    expect(followAt(HIT_AT)).toBe(0);
    for (let time = 0; time < HIT_AT + 1; time += STEP) expect(Math.abs(followAt(time + STEP) - followAt(time)), `at ${time.toFixed(2)} s`).toBeLessThan(0.07);
  });

  it('has the stone in the picture of view 1 all through the last second', () => {
    const spot = VIEWS.terrace;
    for (let left = 5; left > 0.02; left -= STEP) {
      const much = followAt(HIT_AT - left);
      const camera = new PerspectiveCamera(spot.fov + spot.follow.widen * much, 16 / 9, 0.1, 90000);
      camera.position.set(...spot.from);
      camera.lookAt(...spot.to);
      camera.rotation.reorder('YXZ');
      camera.rotation.x += (spot.follow.tilt * much * Math.PI) / 180;
      camera.updateMatrixWorld();
      const seen = new Vector3(...headAt(HIT_AT - left)).project(camera);
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y)), `the stone leaves view 1 at ${left.toFixed(2)} s to go: tilt more in camera/views.js or go back later in followAt`).toBeLessThan(1);
    }
  });
});
