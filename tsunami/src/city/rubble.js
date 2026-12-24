import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { RUBBLE, STREET_STEP, groundHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { GONE } from './pieces.js';
import { createWriter } from './writer.js';

const WOOD = [[0.3, 0.24, 0.17], [0.2, 0.16, 0.12], [0.36, 0.31, 0.24], [0.26, 0.22, 0.18]];
const pick = (list, random) => list[Math.floor(random() * list.length)];

export function torn(w, random, long, wide, thick) {
  const teeth = 6;
  const reach = Math.min(0.42, wide * 1.5, long * 0.3);
  const cut = (broken) => Array.from({ length: teeth + 1 }, () => long / 2 - (broken ? random() ** 1.6 * reach : random() * 0.012));
  const [left, right] = [cut(random() < 0.8), cut(random() < 0.8)];
  const across = (k) => (k / teeth - 0.5) * wide;
  const side = (x, k, y) => [x, y, across(k)];
  const h = thick / 2;
  for (let k = 0; k < teeth; k++) {
    const [a, b, c, d] = [-left[k], right[k], right[k + 1], -left[k + 1]];
    w.quad([side(a, k, h), side(b, k, h), side(c, k + 1, h), side(d, k + 1, h)], [0, 1, 0]);
    w.quad([side(a, k, -h), side(b, k, -h), side(c, k + 1, -h), side(d, k + 1, -h)], [0, -1, 0]);
    w.quad([side(b, k, -h), side(c, k + 1, -h), side(c, k + 1, h), side(b, k, h)], [1, 0, 0]);
    w.quad([side(a, k, -h), side(d, k + 1, -h), side(d, k + 1, h), side(a, k, h)], [-1, 0, 0]);
  }
  for (const k of [0, teeth]) w.quad([side(-left[k], k, -h), side(right[k], k, -h), side(right[k], k, h), side(-left[k], k, h)], [0, 0, k ? 1 : -1]);
}

const bentSheet = (w, long, wide, bend) => w.sheet((s, t) => [(s - 0.5) * long, bend * Math.sin(s * 3) + 0.02 * Math.sin(t * wide * 38), (t - 0.5) * wide], 5, Math.round(wide * 14), { both: true });

export function addRubble({ pieces, core }, b, style) {
  const random = randomFrom(b.id * 31 + 7);
  const [wx, wz] = [b.x1 - b.x0, b.z1 - b.z0];
  const middle = [(b.x0 + b.x1) / 2, b.ground + 0.5, (b.z0 + b.z1) / 2];
  const pen = { piece: pieces.add({ kind: 'rubble', at: middle, size: [wx, RUBBLE + 0.6, wz], building: b.id, state: GONE }), middle, shade: 0.8 };
  const count = Math.round(wx * wz * 0.85);
  for (let k = 0; k < count; k++) {
    const [sx, sz] = [random() * 2 - 1, random() * 2 - 1];
    const heap = (1 - 0.55 * Math.max(Math.abs(sx), Math.abs(sz)) ** 3) * (0.35 + 0.65 * random());
    const matrix = new Matrix4().compose(new Vector3(middle[0] + sx * wx * 0.52, b.ground + 0.05 + RUBBLE * heap, middle[2] + sz * wz * 0.52), new Quaternion().setFromEuler(new Euler((random() - 0.5) * 0.7, random() * 6.283, (random() - 0.5) * 0.6)), new Vector3(1, 1, 1));
    const draw = random();
    core.set({ ...pen, matrix });
    if (draw < 0.34) { core.set({ color: pick(WOOD, random), kind: KIND.planks }); torn(core, random, 1.2 + random() * 2.6, 0.13 + random() * 0.1, 0.03); }
    else if (draw < 0.5) { core.set({ color: pick(WOOD, random), kind: KIND.planks }); torn(core, random, 1.8 + random() * 2.4, 0.12, 0.12); }
    else if (draw < 0.68) { core.set({ color: style.wall, kind: KIND.siding }); torn(core, random, 0.8 + random() * 1.8, 0.5 + random(), 0.09); }
    else if (draw < 0.8) { core.set({ color: [0.33, 0.24, 0.18], kind: KIND.sheetX }); bentSheet(core, 1.2 + random() * 1.2, 0.8, (random() - 0.5) * 0.5); }
    else { core.set({ color: [0.34, 0.15, 0.09], kind: KIND.concrete }); for (let i = 0; i < 4; i++) core.box([i * 0.24 - 0.5, -0.02 + i * 0.012, random() * 0.3], [i * 0.24 - 0.27, 0.01 + i * 0.012, 0.4 + random() * 0.3]); }
  }
  core.set({ matrix: null, shade: 1 });
}

// Written before the event as pieces that wait unseen, because geometry made during it would stop the picture.
export function addHeaps(pieces, buildings) {
  const w = createWriter();
  const random = randomFrom(4711);
  const places = [];
  for (const b of buildings.filter((one) => one.detailed && one.family !== 'kiosk' && one.family !== 'timber')) {
    const first = b.x0 < 100;
    if (first) places.push([b.x0 - 0.05, b.z0 + 1.5 + random() * 2, -1, 0], [b.x0 - 0.05, b.z1 - 2 - random() * 2, -1, 0]);
    const toStreet = (z) => Math.abs(z - Math.round(z / STREET_STEP) * STREET_STEP) < 9;
    if (toStreet(b.z0)) places.push([b.x0 + 2 + random() * (b.x1 - b.x0 - 4), b.z0 - 0.05, 0, -1]);
    if (toStreet(b.z1)) places.push([b.x0 + 2 + random() * (b.x1 - b.x0 - 4), b.z1 + 0.05, 0, 1]);
  }
  for (let k = -2; k <= 2; k++) places.push([68.2, k * STREET_STEP - 1 + random() * 2, 1, 0]);
  for (const [x, z, nx, nz] of places) {
    const [long, deep, high] = [2.2 + random() * 3.2, 0.8 + random() * 0.9, 0.35 + random() * 0.65];
    const ground = groundHeight(x + nx * deep / 2, z + nz * deep / 2);
    const middle = [x + nx * deep / 2, ground + high / 2, z + nz * deep / 2];
    const pen = { piece: pieces.add({ kind: 'heap', at: middle, size: [nx ? deep : long, high, nx ? long : deep], state: GONE }), middle, shade: 0.85 };
    const at = (s, out, y) => [x + nx * out + nz * s, y, z + nz * out + nx * s];
    const top = (s, t) => high * 0.62 * Math.max(0, 1 - Math.abs(2 * s - 1) ** 2.2) * (1 - t) ** 1.6 * (0.8 + 0.2 * Math.sin(s * 19 + x));
    w.set({ ...pen, color: [0.24, 0.185, 0.125], kind: KIND.plaster });
    w.sheet((s, t) => at((s - 0.5) * (long + 1.4) * (nx - nz > 0 ? 1 : -1), t * (deep + 0.5), ground - 0.02 + top(s, t)), 14, 6, { both: true });
    for (let k = 0; k < long * 13; k++) {
      const [s, t] = [random(), random() ** 1.5];
      const spot = at((s - 0.5) * long, t * deep + 0.1, ground + top(s, t) + 0.03 + random() * high * 0.4 * (1 - t));
      const matrix = new Matrix4().compose(new Vector3(...spot), new Quaternion().setFromEuler(new Euler((random() - 0.5) * 0.6, (nx ? Math.PI / 2 : 0) + (random() - 0.5) * 1.9, (random() - 0.5) * 0.7)), new Vector3(1, 1, 1));
      const draw = random();
      const mud = random() * 0.6;
      const tone = pick(WOOD, random).map((v, i) => v * (1 - mud) + [0.17, 0.13, 0.09][i] * mud);
      w.set({ ...pen, matrix, color: tone, kind: KIND.planks });
      if (draw < 0.72) torn(w, random, 0.5 + random() ** 2 * 2.6, 0.05 + random() * 0.14, 0.02 + random() * 0.03);
      else if (draw < 0.86) w.tube([[-0.8 * random() - 0.2, 0, 0], [0, 0.04, 0.05], [0.9 * random() + 0.2, 0, 0]], [0.012, 0.02, 0.008], 4);
      else if (draw < 0.95) torn(w, random, 0.5 + random() * 0.6, 0.4 + random() * 0.4, 0.03);
      else { w.set({ color: [0.3, 0.22, 0.17], kind: KIND.sheetX }); bentSheet(w, 0.8 + random(), 0.6, (random() - 0.5) * 0.4); }
    }
    w.set({ matrix: null });
  }
  return w;
}

export const LOOSE = { beam: { size: [3.4, 0.14, 0.12], mass: 30, count: 60 }, plank: { size: [2.4, 0.035, 0.2], mass: 9, count: 90 }, sheet: { size: [2.1, 0.12, 0.85], mass: 11, count: 40 }, wall: { size: [1.9, 0.1, 1.3], mass: 60, count: 40 } };

export function createLoose({ pieces, herd }) {
  const random = randomFrom(77);
  const out = {};
  for (const [kind, { size, mass, count }] of Object.entries(LOOSE)) {
    out[kind] = [];
    for (let shape = 0; shape < 2; shape++) {
      const w = createWriter({ instanced: true });
      w.set({ middle: [0, 0, 0], shade: 0.95, color: WOOD[shape + (kind === 'plank' ? 2 : 0)], kind: KIND.planks });
      if (kind === 'sheet') { w.set({ color: [0.36, 0.26, 0.19], kind: KIND.sheetX }); bentSheet(w, size[0], size[2], shape ? 0.22 : -0.12); }
      else if (kind === 'wall') { w.set({ color: shape ? [0.42, 0.4, 0.34] : [0.3, 0.36, 0.36], kind: KIND.siding }); torn(w, random, size[0], size[2], size[1]); w.set({ color: WOOD[0], kind: KIND.planks }); for (const x of [-0.6, 0, 0.6]) w.box([x - 0.03, -0.12, -0.6], [x + 0.03, -0.05, 0.6]); }
      else torn(w, random, size[0], size[2], size[1]);
      const flock = herd({ near: [w.geometry()], change: 1e9, reach: 260 });
      for (let k = 0; k < count / 2; k++) out[kind].push(flock.add({ kind, at: [0, -900, k], size, mass, state: GONE }));
    }
  }
  return out;
}
