import { describe, expect, it } from 'vitest';
import { OCCLUDERS, seen, SHADOW_GLSL, SOFT } from '../src/picture/shadow.js';
import { segmentBox } from '../src/sim/geometry.js';
import { createRandom } from '../src/sim/random.js';

const spot = (random) => [random() * 18 - 9, random() * 4, random() * 6 - 3];
const inside = (p) => OCCLUDERS.some(({ min, max }) => p.every((v, i) => v > min[i] - 0.01 && v < max[i] + 0.01));

function deepest(p, q) {
  const long = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  let most = 0;
  for (const box of OCCLUDERS) {
    const enter = segmentBox(p, q, box);
    if (enter === null) continue;
    const back = segmentBox(q, p, box);
    most = Math.max(most, (1 - back - enter) * long);
  }
  return most;
}

describe('light and the boxes of the room', () => {
  it('knows the eight columns, the kiosk and the lift', () => {
    expect(OCCLUDERS).toHaveLength(10);
    expect(SHADOW_GLSL).toContain(`const int BOX_COUNT = 10;`);
  });

  it('passes where the way is free and never through a box, over 4000 pairs', () => {
    const random = createRandom(5);
    let dark = 0;
    let lit = 0;
    for (let i = 0; i < 4000; i++) {
      const [p, q] = [spot(random), spot(random)];
      if (inside(p) || inside(q)) continue;
      const through = deepest(p, q);
      if (through === 0) {
        expect(seen(p, q)).toBe(1);
        lit++;
      } else if (through >= SOFT) {
        expect(seen(p, q)).toBe(0);
        dark++;
      }
    }
    expect(dark).toBeGreaterThan(300);
    expect(lit).toBeGreaterThan(1500);
  });

  it('fades only at a corner', () => {
    const [pillar] = OCCLUDERS;
    const x = pillar.max[0] - 0.02;
    const z = pillar.max[2] - 0.02;
    const share = seen([x - 0.4, 1, z + 0.4], [x + 0.4, 1, z - 0.4]);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(1);
  });
});
