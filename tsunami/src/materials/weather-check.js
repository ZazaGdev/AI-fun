import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, float, instanceIndex, storage, texture, vec2, vec4 } from 'three/tsl';
import { gridUv } from './ground-material.js';
import { highestAt } from './weather.js';

const [MOST, FINE, REACH] = [65536, 0.1, 0.9];

export function createWeatherCheck(renderer, { dress, buildings }) {
  const spots = new StorageBufferAttribute(new Float32Array(MOST * 4), 4);
  const found = new StorageBufferAttribute(new Float32Array(MOST * 4), 4);
  const [read, out] = [storage(spots, 'vec4', MOST).toReadOnly(), storage(found, 'vec4', MOST)];
  let count = 0;
  const walls = [];
  for (const b of buildings) {
    if (!b.detailed || b.family === 'kiosk') continue;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x, z] = [nx > 0 ? b.x1 : b.x0, nz > 0 ? b.z1 : b.z0];
      const long = nx ? b.z1 - b.z0 : b.x1 - b.x0;
      const steps = Math.floor(long / FINE);
      if (count + steps > MOST) throw new Error(`The walls need more than ${MOST} places: raise MOST in weather-check.js.`);
      for (let k = 0; k < steps; k++) spots.array.set([(nx ? x : b.x0 + k * FINE) + nx * REACH, (nx ? b.z0 + k * FINE : z) + nz * REACH, nx ? 0 : 1, nx ? 1 : 0], (count + k) * 4);
      walls.push({ id: b.id, from: count, steps, at: [x, z], side: [nx, nz] });
      count += steps;
    }
  }
  const look = Fn(() => {
    const spot = read.element(instanceIndex).toVar();
    const place = vec2(spot.xy);
    const own = texture(dress.marks, gridUv(place), 0).x.toVar();
    out.element(instanceIndex).assign(vec4(highestAt(dress, place, vec2(spot.zw), own), own, float(0), float(0)));
  })().compute(count);

  return async (fallen = () => false) => {
    renderer.compute(look);
    const data = new Float32Array(await renderer.getArrayBufferAsync(found));
    const worst = { step: 0, over: 0, seen: 0, at: null };
    for (const { id, from, steps, at, side } of walls) {
      if (fallen(id)) continue;
      for (let k = 1; k < steps; k++) {
        const [a, b] = [data[(from + k - 1) * 4], data[(from + k) * 4]];
        if (a < -10 || b < -10) continue;
        const step = Math.abs(b - a);
        worst.seen++;
        if (step > 0.15) worst.over++;
        if (step > worst.step) Object.assign(worst, { step, at: [at[0] + (side[0] ? 0 : k * FINE), at[1] + (side[0] ? k * FINE : 0)], id });
      }
    }
    return worst;
  };
}
