import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { VIEWS } from '../src/camera/views.js';
import { HIT_AT, STEP, UP } from '../src/event/script.js';
import { COUNT, SCRIPT_WAY, aheadOfHit, createSparks, sparkAt } from '../src/fall/sparks.js';
import { groundHeight } from '../src/ground/height.js';

const eachStep = (from, to, look) => {
  for (let time = from; time <= to; time += STEP) look(time);
};

describe('the glowing pieces', () => {
  const sparks = createSparks();

  it('are the same in two runs', () => {
    expect(createSparks()).toEqual(sparks);
  });

  it('are let go a third in the flare and the rest until a quarter of a second to go, thicker towards the end', () => {
    expect(sparks).toHaveLength(COUNT);
    expect(sparks.every((p) => p.letGo >= 0.25 && p.letGo <= 3.15)).toBe(true);
    expect(sparks.filter((p) => p.letGo >= 2.8).length / COUNT).toBeGreaterThan(0.28);
    const rest = sparks.filter((p) => p.letGo < 2.8);
    expect(rest.filter((p) => p.letGo < 1.5).length).toBeGreaterThan(rest.filter((p) => p.letGo >= 1.5).length * 1.5);
  });

  it('never pass the head, never glow before they are let go and are not seen under the ground', () => {
    let lit = 0;
    eachStep(HIT_AT - 3.4, HIT_AT + 1.8, (time) => {
      for (const spark of sparks) {
        const { at, power } = sparkAt(spark, time);
        if (!power) continue;
        lit++;
        const since = time - (HIT_AT - spark.letGo);
        expect(since).toBeGreaterThan(0);
        // Gravity is left out, because it pulls a piece down and not ahead.
        const reached = aheadOfHit(at) + UP[1] * (9.81 / 2) * since * since;
        expect(reached, 'a piece passes the head: raise the least drag in createSparks of src/fall/sparks.js, or shorten its life').toBeGreaterThan(SCRIPT_WAY.left(HIT_AT - time) - 1e-6);
        expect(at[1]).toBeGreaterThan(groundHeight(at[0], at[2]));
      }
    });
    expect(lit).toBeGreaterThan(1000);
  });

  it('are all dark 1.8 s after the hit', () => {
    eachStep(HIT_AT + 1.8, HIT_AT + 6, (time) => expect(sparks.every((p) => sparkAt(p, time).power === 0)).toBe(true));
  });

  it('still glow high in the sky a second after the hit, in view 1 and not in a ring', () => {
    const { from, to, fov } = VIEWS.terrace;
    const camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 90000);
    camera.position.set(...from);
    camera.lookAt(...to);
    camera.updateMatrixWorld();
    const high = sparks.map((p) => sparkAt(p, HIT_AT + 1)).filter(({ at, power }) => power > 0 && at[1] - groundHeight(at[0], at[2]) > 25);
    const seen = high.filter(({ at }) => {
      const p = new Vector3(...at).project(camera);
      return Math.max(Math.abs(p.x), Math.abs(p.y)) < 1;
    });
    expect(seen.length, 'give more pieces a high drag and a long life, as the flakes of createSparks have, and let them hang lower').toBeGreaterThanOrEqual(4);
    const far = high.map(({ at }) => aheadOfHit(at));
    expect(Math.max(...far) - Math.min(...far), 'at one distance they stand in a ring like a firework: spread where dragFor lets them hang').toBeGreaterThan(150);
  });
});
