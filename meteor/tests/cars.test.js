import { describe, expect, it } from 'vitest';
import { BODIES } from '../src/cars/body.js';
import { parkedCars } from '../src/cars/cars.js';
import { createLayout, inside } from '../src/city/layout.js';
import { CROSS, LANES, MAIN, SHORE_ROAD, SQUARE, STREET_HALF } from '../src/ground/height.js';

const buildings = createLayout();
const cars = parkedCars(buildings);
const name = (car) => `${car.body} at ${car.x.toFixed(1)}, ${car.z.toFixed(1)}`;
// A car's front is at its -z end.
const headingOf = (car) => [-Math.sin(car.yaw), -Math.cos(car.yaw)];

const streets = [
  ...[...LANES, MAIN.z].map((at) => ({ along: 0, at, half: at === MAIN.z ? MAIN.half : STREET_HALF })),
  ...CROSS.map((at) => ({ along: 1, at, half: STREET_HALF })),
  { along: 1, at: (SHORE_ROAD.from + SHORE_ROAD.to) / 2, half: (SHORE_ROAD.to - SHORE_ROAD.from) / 2 },
];

function corners(car, shrink = 0) {
  const [fx, fz] = headingOf(car);
  const [long, wide] = [BODIES[car.body].long / 2 - shrink, BODIES[car.body].wide / 2 - shrink];
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([l, w]) => [car.x + fx * long * l - fz * wide * w, car.z + fz * long * l + fx * wide * w]);
}

function overlap(a, b) {
  return [a, b].every((shape) => shape.every((p, i) => {
    const q = shape[(i + 1) % shape.length];
    const axis = [q[1] - p[1], p[0] - q[0]];
    const reach = (other) => other.map(([x, z]) => x * axis[0] + z * axis[1]);
    const [u, v] = [reach(a), reach(b)];
    return Math.max(...u) > Math.min(...v) && Math.max(...v) > Math.min(...u);
  }));
}

describe('the parked cars', () => {
  it('stand beside the kerb on the right-hand side, heading along their street', () => {
    const wrong = [];
    let onStreets = 0;
    for (const car of cars) {
      if (inside(SQUARE, car.x, car.z)) continue;
      const forward = headingOf(car);
      const along = Math.abs(forward[0]) > Math.abs(forward[1]) ? 0 : 1;
      const street = streets.find((s) => s.along === along && Math.abs([car.x, car.z][1 - along] - s.at) < s.half);
      if (!street) {
        wrong.push(`${name(car)} is not along a street`);
        continue;
      }
      onStreets++;
      const right = [-forward[1], forward[0]];
      const aside = ([car.x, car.z][1 - along] - street.at) * right[1 - along];
      const gap = street.half - aside - BODIES[car.body].wide / 2;
      if (Math.abs(forward[along]) < Math.cos(0.06)) wrong.push(`${name(car)} stands askew`);
      else if (aside < 0) wrong.push(`${name(car)} is on the left-hand side`);
      else if (gap < 0 || gap > 0.6) wrong.push(`${name(car)} is ${gap.toFixed(2)} m from the kerb`);
    }
    expect(wrong).toEqual([]);
    expect(onStreets).toBeGreaterThan(60);
  });

  it('touch no other car and no house', () => {
    const clashes = [];
    const shapes = cars.map((car) => corners(car));
    for (const [i, car] of cars.entries()) {
      for (let j = i + 1; j < cars.length; j++) if (overlap(shapes[i], shapes[j])) clashes.push(`${name(car)} and ${name(cars[j])}`);
      for (const b of buildings) {
        if (overlap(shapes[i], [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]])) clashes.push(`${name(car)} and building ${b.id}`);
      }
    }
    expect(clashes).toEqual([]);
  });
});
