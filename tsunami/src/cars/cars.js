import { SHORE_ROAD, CROSS_STREETS, KERB, STREET_HALF, STREET_STEP, cityHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { createGlassMaterial } from '../materials/glass.js';
import { createSolidMaterial } from '../materials/solid.js';
import { createWriter } from '../city/writer.js';
import { BODIES, writeCar } from './body.js';

export const PAINTS = [[0.62, 0.62, 0.6], [0.34, 0.35, 0.36], [0.025, 0.027, 0.03], [0.3, 0.025, 0.02], [0.03, 0.07, 0.17], [0.5, 0.45, 0.34], [0.05, 0.12, 0.1], [0.14, 0.15, 0.16], [0.18, 0.28, 0.34], [0.45, 0.3, 0.06]];

export function parkedCars(buildings, seed = 5) {
  const random = randomFrom(seed);
  const out = [];
  const put = (x, z, yaw, room) => {
    const names = ['hatchback', 'hatchback', 'saloon', 'saloon', 'hatchback', 'van', 'pickup'].filter((name) => BODIES[name].long < room - 0.5);
    const body = names[Math.floor(random() * names.length)];
    out.push({ body, x: x + (random() - 0.5) * 0.1, z: z + (random() - 0.5) * 0.1, yaw: yaw + (random() - 0.5) * 0.05, paint: Math.floor(random() * PAINTS.length), plate: out.length });
  };
  for (const z0 of [-120, -60, 0, 60, 120]) {
    for (const side of [-1, 1]) for (let x = 88; x < 128; x += 5.6) if (random() < 0.62) put(x, z0 + side * (STREET_HALF - 1.02), side > 0 ? Math.PI / 2 : -Math.PI / 2, 5.6);
  }
  for (let z = -112; z < 114; z += 5.9) {
    if (Math.abs(z - Math.round(z / STREET_STEP) * STREET_STEP) < 9) continue;
    if (random() < 0.6) put(SHORE_ROAD.to - 1.35, z, 0, 5.9);
    if (random() < 0.35) put(CROSS_STREETS[0].from + 1.05, z, Math.PI, 5.9);
  }
  return out;
}

export function createCars({ pieces, materials, signs, library, fields, herd }, { sky, buildings }) {
  const paint = createSolidMaterial(library, fields, pieces, { paint: true });
  const glass = createGlassMaterial(fields, pieces, sky, { clear: true, dark: true });
  const cars = [];
  const places = parkedCars(buildings);
  for (const [name, spec] of Object.entries(BODIES)) for (const variant of [0, 1]) {
    const mine = places.filter((p) => p.body === name && p.plate % 2 === variant);
    if (!mine.length) continue;
    const write = (fine) => {
      const parts = { solid: createWriter({ instanced: true }), glass: createWriter({ instanced: true, extra: 4 }), printed: createWriter({ instanced: true, extra: 4 }) };
      for (const part of Object.values(parts)) part.set({ middle: [0, spec.long * 0.14, 0] });
      writeCar({ ...spec, dark: variant === 1 && name !== 'saloon' }, { ...parts, fine, corners: signs.corners(signs.plates[(places.indexOf(mine[0]) * 5) % 24]) });
      return Object.values(parts).map((w) => w.geometry());
    };
    const flock = herd({ near: write(true), far: write(false), materials: [paint, glass, materials.printed], change: 38, order: 1 });
    for (const car of mine) {
      const at = [car.x, cityHeight(car.x) - KERB + spec.long * 0.14, car.z];
      const id = flock.add({ kind: 'car', at, size: [spec.wide, 1.45, spec.long], mass: spec.mass, yaw: car.yaw });
      pieces.tint(id, PAINTS[car.paint]);
      cars.push({ id, ...car });
    }
  }
  return { cars };
}
