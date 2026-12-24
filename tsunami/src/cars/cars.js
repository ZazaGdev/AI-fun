import { SHORE_ROAD, CROSS_STREETS, KERB, STREET_HALF, STREET_STEP, cityHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { createGlassMaterial } from '../materials/glass.js';
import { createSolidMaterial } from '../materials/solid.js';
import { createWriter } from '../city/writer.js';
import { BODIES, writeCar } from './body.js';

export const PAINTS = [[0.55, 0.55, 0.53], [0.27, 0.28, 0.29], [0.02, 0.021, 0.023], [0.2, 0.012, 0.01], [0.018, 0.045, 0.12], [0.36, 0.32, 0.24], [0.03, 0.075, 0.06], [0.09, 0.096, 0.104], [0.1, 0.17, 0.215], [0.5, 0.5, 0.49]];

export function parkedCars(buildings, seed = 5) {
  const random = randomFrom(seed);
  const out = [];
  // By colour and not by number, because two of the greys and both whites cannot be told apart from ten metres off.
  const unlike = (a, b) => PAINTS[a].reduce((sum, v, k) => sum + Math.abs(Math.sqrt(v) - Math.sqrt(PAINTS[b][k])), 0) > 0.35;
  const put = (x, z, yaw, room) => {
    const names = ['hatchback', 'hatchback', 'saloon', 'saloon', 'hatchback', 'van', 'pickup'].filter((name) => BODIES[name].long < room - 0.5);
    const body = names[Math.floor(random() * names.length)];
    const near = out.filter((car) => Math.hypot(car.x - x, car.z - z) < 26).slice(-4);
    let paint = Math.floor(random() * PAINTS.length);
    for (let k = 0; k < PAINTS.length && near.some((car) => !unlike(car.paint, paint)); k++) paint = (paint + 3) % PAINTS.length;
    out.push({ body, x: x + (random() - 0.5) * 0.1, z: z + (random() - 0.5) * 0.1, yaw: yaw + (random() - 0.5) * 0.05, paint, plate: out.length });
  };
  // The town drives on the right, and a car's front is at its -z end.
  for (const z0 of [-120, -60, 0, 60, 120]) {
    for (const side of [-1, 1]) for (let x = 88; x < 128; x += 5.6) if (random() < 0.37) put(x, z0 + side * (STREET_HALF - 1.15), side > 0 ? -Math.PI / 2 : Math.PI / 2, 5.6);
  }
  for (let z = -112; z < 114; z += 5.9) {
    if (Math.abs(z - Math.round(z / STREET_STEP) * STREET_STEP) < 9) continue;
    if (random() < 0.36) put(SHORE_ROAD.to - 1.35, z, 0, 5.9);
    if (random() < 0.24) put(CROSS_STREETS[0].from + 1.15, z, Math.PI, 5.9);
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
    const flock = herd({ near: write(true), far: write(false), materials: [paint, glass, materials.printed], change: 26, reach: 420, order: 1 });
    for (const car of mine) {
      const at = [car.x, cityHeight(car.x) - KERB + spec.long * 0.14, car.z];
      const id = flock.add({ kind: 'car', at, size: [spec.wide, 1.45, spec.long], mass: spec.mass, yaw: car.yaw });
      pieces.tint(id, PAINTS[car.paint]);
      cars.push({ id, ...car });
    }
  }
  return { cars };
}
