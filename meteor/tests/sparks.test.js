import { describe, expect, it } from 'vitest';
import { BRAKING, FINAL_SPEED, HIT_AT, STEP, TOP_SPEED, UP, distanceLeft } from '../src/event/script.js';
import { COUNT, SCRIPT_WAY, aheadOfHit, createSparks, sparkAt } from '../src/fall/sparks.js';
import { groundHeight } from '../src/ground/height.js';

const wayOf = (final, braking) => {
  const fast = braking * Math.log(TOP_SPEED / final);
  const reach = final * braking;
  return { braking, left: (s) => (s <= 0 ? 0 : s <= fast ? reach * Math.expm1(s / braking) : reach * (TOP_SPEED / final - 1) + TOP_SPEED * (s - fast)) };
};
const SLOW = wayOf(565, 1.1);
const WAYS = [['as the script has it', SCRIPT_WAY], ['at 565 m/s braked over 1.1 s', SLOW], ['at 3000 m/s braked over 4.5 s', wayOf(3000, 4.5)]];

const eachStep = (from, to, look) => {
  for (let time = from; time <= to; time += STEP) look(time);
};

describe('the glowing pieces', () => {
  const sparks = createSparks();

  it('are the same in two runs', () => {
    expect(createSparks()).toEqual(sparks);
  });

  it('are measured against the way of the script', () => {
    const own = wayOf(FINAL_SPEED, BRAKING);
    for (const s of [0.1, 1, 2.9, 5]) expect(own.left(s)).toBeCloseTo(distanceLeft(s), 6);
  });

  it('are let go a third in the flare and the rest until a quarter of a second to go, thicker towards the end', () => {
    expect(sparks).toHaveLength(COUNT);
    expect(sparks.every((p) => p.letGo >= 0.25 && p.letGo <= 3.15)).toBe(true);
    expect(sparks.filter((p) => p.letGo >= 2.8).length / COUNT).toBeGreaterThan(0.28);
    const rest = sparks.filter((p) => p.letGo < 2.8);
    expect(rest.filter((p) => p.letGo < 1.5).length).toBeGreaterThan(rest.filter((p) => p.letGo >= 1.5).length * 1.5);
  });

  it.each(WAYS)('never pass the head, never glow before they are let go and are not seen under the ground, %s', (_, way) => {
    const made = createSparks(way);
    let lit = 0;
    eachStep(HIT_AT - 3.4, HIT_AT + 1.8, (time) => {
      for (const spark of made) {
        const { at, power } = sparkAt(spark, time);
        if (!power) continue;
        lit++;
        const since = time - (HIT_AT - spark.letGo);
        expect(since).toBeGreaterThan(0);
        // Gravity is left out, because it pulls a piece down and not ahead.
        const reached = aheadOfHit(at) + UP[1] * (9.81 / 2) * since * since;
        expect(reached, 'a piece passes the head: raise the least drag in createSparks of src/fall/sparks.js, or shorten its life').toBeGreaterThan(way.left(HIT_AT - time) - 1e-6);
        expect(at[1]).toBeGreaterThan(groundHeight(at[0], at[2]));
      }
    });
    expect(lit).toBeGreaterThan(1000);
  });

  it.each(WAYS)('are all dark 1.8 s after the hit, %s', (_, way) => {
    const made = createSparks(way);
    eachStep(HIT_AT + 1.8, HIT_AT + 6, (time) => expect(made.every((p) => sparkAt(p, time).power === 0)).toBe(true));
  });

  // Only at the built speed: a faster stone takes every piece this far behind it into the ground first.
  it('still glow high in the sky a second after the hit', () => {
    const high = createSparks(SLOW).map((p) => sparkAt(p, HIT_AT + 1)).filter(({ at, power }) => power > 0 && at[1] - groundHeight(at[0], at[2]) > 25);
    expect(high.length, 'give more pieces a high drag and a long life, as the flakes of createSparks have').toBeGreaterThanOrEqual(4);
  });
});
