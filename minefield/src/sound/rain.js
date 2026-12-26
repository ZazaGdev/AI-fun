import { CRUMBS, CLODS, STRIDE } from '../blast/earth-path.js';
import { centreOf } from '../field/layout.js';
import { clamp, hash } from '../field/noise.js';

export const BIN = 0.1;
export const MOST_GRAINS = 30;
export const MOST_TICKS = 6;
export const NEAR_PLATE = 0.3;

export function landingsOf({ crumbs, clods }, index) {
  const found = [];
  for (const [rows, each] of [[crumbs, CRUMBS], [clods, CLODS]]) {
    for (let at = index * each * STRIDE; at < (index + 1) * each * STRIDE; at += STRIDE) {
      if (rows[at + 16] > 0) found.push(rows[at + 3] + rows[at + 11], rows[at + 8], rows[at + 10]);
    }
  }
  return found;
}

// Read from the meshes, because earth.js keeps its rows to itself and every geometry holds them as its first attribute.
export function rowsOf(earth) {
  const [crumbs, clods] = earth.meshes.map((mesh) => mesh.geometry.getAttribute('e0').data.array);
  return { crumbs, clods };
}

export function binsOf(landings, plates) {
  const bins = new Map();
  const centres = plates.map(centreOf);
  for (let i = 0; i < landings.length; i += 3) {
    const [time, x, z] = [landings[i], landings[i + 1], landings[i + 2]];
    const key = Math.floor(time / BIN);
    let bin = bins.get(key);
    if (!bin) bins.set(key, (bin = { key, count: 0, near: 0, x: 0, z: 0 }));
    bin.count++;
    bin.x += x;
    bin.z += z;
    if (centres.some(([px, pz]) => Math.abs(x - px) < NEAR_PLATE && Math.abs(z - pz) < NEAR_PLATE)) bin.near++;
  }
  return [...bins.values()]
    .sort((a, b) => a.key - b.key)
    .map((bin) => ({ ...bin, at: bin.key * BIN, x: bin.x / bin.count, z: bin.z / bin.count }));
}

// Not one grain a piece: hundreds land in a tenth of a second, and the ear hears only that there are more of them.
export function grainsOf({ key, count, near }, seed) {
  const own = (k, salt) => hash(seed + k * 131, key, salt);
  const made = (name, k, salt, gain) => ({ name, offset: own(k, salt) * BIN, gain: gain * (0.35 + 0.65 * own(k, salt + 1) ** 2), pace: 0.8 + 0.5 * own(k, salt + 2) });
  const loud = clamp(Math.sqrt(count / 250), 0.2, 1);
  const grains = Array.from({ length: Math.min(MOST_GRAINS, Math.ceil(count ** 0.6 * 0.55)) }, (_, k) => made(`grain${1 + Math.floor(own(k, 521) * 4)}`, k, 522, loud));
  const ticks = Array.from({ length: Math.min(MOST_TICKS, Math.ceil(Math.sqrt(near) * 0.5)) }, (_, k) => made(`tick${1 + Math.floor(own(k, 531) * 3)}`, k, 532, 1));
  return { grains, ticks };
}
