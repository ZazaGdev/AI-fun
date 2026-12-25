import { CROSS, LANES, MAIN, SHORE_ROAD, STREET_HALF, cityHeight, groundHeight, isRoad } from '../ground/height.js';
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
  const clearOf = (at, streets, room) => streets.every((c) => Math.abs(at - c) > room);
  for (const lane of [...LANES, MAIN.z]) {
    const half = lane === MAIN.z ? MAIN.half : STREET_HALF;
    for (const side of [-1, 1]) for (let x = 88; x < 292; x += 5.8) {
      if (random() < (lane === MAIN.z ? 0.2 : 0.3) && isRoad(x, lane) && clearOf(x, CROSS, STREET_HALF + 4)) put(x, lane + side * (half - 1.15), side > 0 ? -Math.PI / 2 : Math.PI / 2, 5.8);
    }
  }
  for (let z = -195; z < 196; z += 5.9) {
    if (!clearOf(z, [...LANES, MAIN.z], 9)) continue;
    if (random() < 0.3) put(SHORE_ROAD.to - 1.35, z, 0, 5.9);
    for (const [i, c] of CROSS.entries()) {
      const side = i % 2 ? 1 : -1;
      if (random() < 0.17) put(c + side * (STREET_HALF - 1.15), z, side > 0 ? 0 : Math.PI, 5.9);
    }
  }
  for (const [x, z] of [[131, 26], [134, 26], [140, 26], [149, 26.5], [155, 26.5], [158, 26.5], [164, 26.5], [170, 26.5], [165, 5], [134, -2]]) {
    put(x, z, (random() < 0.5 ? 0 : Math.PI) + (z < 10 ? Math.PI / 2 : 0), 5.6);
  }
  return out;
}

export function carTurn(x, yaw) {
  const slope = Math.atan((cityHeight(x + 1.5) - cityHeight(x - 1.5)) / 3);
  const [s, c] = [Math.sin(slope / 2), Math.cos(slope / 2)];
  const [a, b] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
  return [-s * a, c * a, s * b, c * b];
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
      const at = [car.x, groundHeight(car.x, car.z) + spec.long * 0.14, car.z];
      const id = flock.add({ kind: 'car', at, size: [spec.wide, 1.45, spec.long], mass: spec.mass, turn: carTurn(car.x, car.yaw) });
      pieces.tint(id, PAINTS[car.paint]);
      cars.push({ id, ...car });
    }
  }
  return { cars };
}
