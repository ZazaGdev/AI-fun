import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { LEANS, PLATE_REACH, blowRod, cornersOf, leanPlate, plateBlown } from '../src/blast/lean.js';
import { blastsOf } from '../src/blast/script.js';
import { craterAt } from '../src/blast/crater.js';
import { soilHeight } from '../src/field/soil-height.js';
import { centreOf } from '../src/field/layout.js';
import { flagAt } from '../src/things/flag-pose.js';
import { PLATE_OUT, restingSign } from '../src/things/sign-pose.js';

const DEG = Math.PI / 180;
const MINES = [42, 33, 50, 11, 20, 64, 70, 8, 58, 25];

const nearPlates = (seed) => {
  const blasts = blastsOf({ mines: MINES, hit: 42, seed, start: 10 });
  const squares = Array.from({ length: 81 }, (_, i) => i).filter((square) => !MINES.includes(square) && plateBlown(seed, square, blasts));
  return { blasts, squares };
};

const standingAt = (seed, square, blasts, now) => {
  const { position, quaternion } = restingSign(seed, square);
  leanPlate(plateBlown(seed, square, blasts), now, quaternion);
  return { position, quaternion };
};

const GAMES = [3, 7, 11, 19, 23].map((seed) => ({ seed, ...nearPlates(seed) }));

describe('the plates beside a blast', () => {
  it('are those nearer than the reach', () => {
    for (const { seed, blasts, squares } of GAMES) {
      expect(squares.length).toBeGreaterThan(10);
      for (const square of squares) {
        const { position } = restingSign(seed, square);
        expect(blasts.some((blast) => Math.hypot(position.x - blast.x, position.z - blast.z) < PLATE_REACH)).toBe(true);
      }
    }
  });

  it('lean away by some degrees, are at rest within a second, and stand still before their blast', () => {
    for (const { seed, blasts, squares } of GAMES) {
      for (const square of squares) {
        const plan = plateBlown(seed, square, blasts);
        const rest = restingSign(seed, square).quaternion.clone();
        expect(standingAt(seed, square, blasts, plan.at - 0.01).quaternion.angleTo(rest)).toBeCloseTo(0, 6);
        const after = standingAt(seed, square, blasts, 30).quaternion;
        const angle = after.angleTo(rest) / DEG;
        expect(angle).toBeGreaterThanOrEqual(plan.hits.length > 1 ? 0 : LEANS[0] - 0.1);
        if (!plan.knocked) expect(angle).toBeLessThanOrEqual(LEANS[1] * 1.13);
        expect(standingAt(seed, square, blasts, 60).quaternion.angleTo(after)).toBeCloseTo(0, 6);
      }
    }
  });

  it('lie on the soil when knocked over, about one in five of them', () => {
    let knocked = 0;
    let all = 0;
    for (const { seed, blasts, squares } of GAMES) {
      all += squares.length;
      for (const square of squares) {
        if (!plateBlown(seed, square, blasts).knocked) continue;
        knocked++;
        const { position, quaternion } = standingAt(seed, square, blasts, 30);
        const gaps = cornersOf(position, quaternion).map((at) => at.y - soilHeight(at.x, at.z) - craterAt(at.x, at.z, blasts, 1e9, () => 1));
        expect(Math.min(...gaps)).toBeLessThan(0.02);
        expect(Math.min(...gaps)).toBeGreaterThan(-0.03);
      }
    }
    expect(knocked / all).toBeGreaterThan(0.08);
    expect(knocked / all).toBeLessThan(0.3);
  });

  it('still show their face to the eye on four of five', () => {
    const eye = new Vector3(0, 0.85, 0.52).normalize();
    for (const { seed, blasts, squares } of GAMES) {
      const seen = squares.filter((square) => PLATE_OUT.clone().applyQuaternion(standingAt(seed, square, blasts, 30).quaternion).dot(eye) > 0.45);
      expect(seen.length / squares.length).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('stand upright again with no blast, as after R', () => {
    for (const { seed, squares } of GAMES) for (const square of squares) expect(plateBlown(seed, square, [])).toBeNull();
  });
});

describe('a flag beside a blast', () => {
  const [{ blasts }] = GAMES;
  const [x, z] = centreOf(42);
  const square = 43;
  const rodAt = (now, flagged, list = blasts) => {
    const position = new Vector3();
    const quaternion = new Quaternion();
    flagAt(3, square, { from: 0 }, now, 0, position, quaternion);
    const before = quaternion.clone();
    blowRod(3, square, flagged, list, now, position, quaternion);
    return { position, quaternion, leans: quaternion.angleTo(before) / DEG };
  };

  it('whips, and the one nearest to the mine stays leaning away from it', () => {
    const whipped = Math.max(...[0.05, 0.1, 0.18, 0.3].map((t) => rodAt(blasts[0].at + t, [square]).leans));
    expect(whipped).toBeGreaterThan(5);
    const after = rodAt(40, [square]);
    expect(after.leans).toBeGreaterThan(8);
    const top = new Vector3(0, 1, 0).applyQuaternion(after.quaternion);
    const [sx, sz] = centreOf(square);
    expect(top.x * (sx - x) + top.z * (sz - z)).toBeGreaterThan(0);
  });

  it('stands as before with no blast', () => {
    expect(rodAt(40, [square], []).leans).toBe(0);
  });
});
