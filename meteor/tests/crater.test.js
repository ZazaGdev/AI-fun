import { describe, expect, it } from 'vitest';
import { CRATER, MAP, craterAt, craterFinal, craterMap, rimAt, surfaceAt } from '../src/blast/crater.js';
import { HIT, groundHeight, walkHeight } from '../src/ground/height.js';
import { randomFrom } from '../src/ground/noise.js';

const at = (angle, r) => [HIT.x + Math.cos(angle) * r, HIT.z + Math.sin(angle) * r];
const angles = Array.from({ length: 720 }, (_, k) => (k / 720) * Math.PI * 2);

describe('the crater', () => {
  it('joins the ground at 46 m without a step', () => {
    for (const angle of angles) {
      const [x, z] = at(angle, CRATER.reach - 0.02);
      expect(Math.abs(surfaceAt(x, z, 9) - groundHeight(x, z)), `a step at angle ${angle}: fade shape() to 0 before CRATER.reach`).toBeLessThan(0.03);
      const [a, b] = at(angle, CRATER.reach + 0.02);
      expect(surfaceAt(a, b, 9)).toBe(walkHeight(a, b));
    }
  });

  it('is 11 m deep with a rim of about 3 m, uneven', () => {
    const middle = angles.map((angle) => craterFinal(...at(angle, 2)));
    expect(Math.min(...middle)).toBeLessThan(-CRATER.depth + 1.5);
    expect(Math.max(...middle)).toBeGreaterThan(-CRATER.depth - 1.5);
    const rims = angles.map((angle) => Math.max(...Array.from({ length: 24 }, (_, k) => craterFinal(...at(angle, rimAt(angle) - 2 + k * 0.2)))));
    const mean = rims.reduce((a, b) => a + b, 0) / rims.length;
    expect(mean).toBeGreaterThan(2.3);
    expect(mean).toBeLessThan(3.9);
    expect(Math.max(...rims) - Math.min(...rims)).toBeGreaterThan(1.2);
    const radii = angles.map(rimAt);
    expect(Math.min(...radii)).toBeGreaterThan(CRATER.rim * 0.87);
    expect(Math.max(...radii)).toBeLessThan(CRATER.rim * 1.13);
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(2.5);
  });

  it('is not there before the hit, overshoots at the rim and is done after 1.6 s', () => {
    const [x, z] = at(0.4, rimAt(0.4));
    expect(craterAt(x, z, -1)).toBe(0);
    expect(craterAt(x, z, 0.9)).toBeGreaterThan(craterAt(x, z, 1.6));
    for (const r of [0, 12, 27, 34]) {
      const [a, b] = at(1.1, r);
      expect(craterAt(a, b, CRATER.grown)).toBeCloseTo(craterAt(a, b, 60), 9);
    }
    expect(Math.abs(craterAt(HIT.x, HIT.z, 0.2))).toBeLessThan(CRATER.depth * 0.5);
  });

  it('gives plain code what the map of the shader holds', () => {
    const { data, map } = craterMap();
    expect(map.image.data).toBe(data);
    const random = randomFrom(9);
    const pitch = MAP.wide / (MAP.cells - 1);
    for (let k = 0; k < 500; k++) {
      const [i, j] = [Math.floor(random() * (MAP.cells - 1)), Math.floor(random() * (MAP.cells - 1))];
      const [fx, fz] = [random(), random()];
      const read = (a, b) => data[(j + b) * MAP.cells + i + a];
      const top = read(0, 0) * (1 - fx) + read(1, 0) * fx;
      const low = read(0, 1) * (1 - fx) + read(1, 1) * fx;
      expect(Math.abs(craterFinal(MAP.x0 + (i + fx) * pitch, MAP.z0 + (j + fz) * pitch) - (top * (1 - fz) + low * fz))).toBeLessThan(0.02);
    }
  });
});
