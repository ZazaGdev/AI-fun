import { describe, expect, it } from 'vitest';
import { parkedCars } from '../src/cars/cars.js';
import { createLayout, inside } from '../src/city/layout.js';
import { fateOf } from '../src/damage/fate.js';
import { createRubble } from '../src/damage/rubble.js';
import { afterGround } from '../src/damage/rubble-mesh.js';
import { STEP } from '../src/event/script.js';
import { burnAt, createPlaces } from '../src/fires/places.js';
import { HIT, groundHeight } from '../src/ground/height.js';

const buildings = createLayout();
for (const b of buildings) b.fate = fateOf(b, buildings);
const rubble = createRubble(buildings, afterGround);
const cars = parkedCars(buildings);
const fires = createPlaces(buildings, rubble, cars);
const of = (kind) => fires.filter((f) => f.kind === kind);
const name = (f) => `the ${f.kind} fire at ${f.x.toFixed(0)}, ${f.z.toFixed(0)}`;

describe('the fires of the town', () => {
  it('are the same in two runs', () => {
    expect(createPlaces(buildings, rubble, cars)).toEqual(fires);
  });

  it('are nine fallen houses, two roofs further out and four cars, apart from each other and round the hit', () => {
    expect([of('house').length, of('roof').length, of('car').length]).toEqual([9, 2, 4]);
    for (const [i, a] of fires.entries()) for (const b of fires.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z), `${name(a)} and ${name(b)}`).toBeGreaterThan(20);
    const ways = fires.map((f) => Math.atan2(f.z - HIT.z, f.x - HIT.x)).sort((a, b) => a - b);
    const gaps = ways.map((w, i) => (i ? w - ways[i - 1] : w + 2 * Math.PI - ways.at(-1)));
    expect(Math.max(...gaps), 'a side of the hit has no fire: change the wishes in src/fires/places.js').toBeLessThan(Math.PI / 2);
  });

  it('stand on rubble, floor or car and none within 46 m of the hit', () => {
    for (const fire of fires) {
      expect(Math.hypot(fire.x - HIT.x, fire.z - HIT.z), name(fire)).toBeGreaterThan(46);
      if (fire.kind === 'car') {
        const car = cars.find((c) => c.plate === fire.car);
        expect([fire.x, fire.z], name(fire)).toEqual([car.x, car.z]);
        expect(fire.y - groundHeight(car.x, car.z), name(fire)).toBeLessThan(1);
        continue;
      }
      const b = buildings.find((o) => o.id === fire.building);
      expect(inside(b, fire.x, fire.z), name(fire)).toBe(true);
      if (fire.kind === 'house') {
        expect(rubble.heightAt(fire.x, fire.z), `${name(fire)} has no rubble under it`).toBeGreaterThan(0.3);
        expect(Math.abs(fire.y - rubble.top(fire.x, fire.z)), `${name(fire)} stands off its rubble`).toBeLessThan(0.5);
      } else {
        expect(fire.y, name(fire)).toBeGreaterThan(b.ground + 3);
        expect(fire.y, `${name(fire)} hangs over its house`).toBeLessThan(b.ground + b.height);
      }
    }
  });

  it('are dark before their start, begin small, grow without a jump and stay large', () => {
    for (const fire of fires) {
      expect(fire.start, name(fire)).toBeGreaterThanOrEqual(4);
      expect(fire.start, name(fire)).toBeLessThanOrEqual(40);
      expect(burnAt(fire, fire.start)).toBe(0);
      expect(burnAt(fire, fire.start + 5)).toBeLessThan(0.25);
      let was = 0;
      for (let since = 0; since < 240; since += STEP) {
        const now = burnAt(fire, since);
        expect(Math.abs(now - was), `${name(fire)} jumps at ${since.toFixed(2)} s`).toBeLessThanOrEqual(0.02);
        was = now;
      }
      for (let since = fire.start + 120; since < 240; since += 1) expect(burnAt(fire, since), name(fire)).toBeGreaterThan(0.8);
    }
  });
});
