import { groundHeight, riverCourse, underWater } from './ground-height.js';
import { KINDS } from './layout.js';
import { randomFrom } from './noise.js';
import { END_U } from './path.js';
import { APEX_U, GAPS, POOL, WATER, lipAt, strikeAt } from './river-shape.js';

const DROWNS = ['fern', 'shrub', 'grass', 'cone', 'bark', 'branch', 'roots'];

export const inRiver = (thing) => DROWNS.includes(thing.kind) && underWater(thing.x, thing.z, 0.015);

export function riverDressing(seed = 57) {
  const random = randomFrom(seed);
  const out = [];
  const put = (kind, x, y, u, size, pitch = (random() - 0.5) * 0.3) => {
    const k = KINDS[kind];
    out.push({ kind, x, z: -u, y, size, turn: random() * Math.PI * 2, pitch, model: k.models[Math.floor(random() * k.models.length)] });
  };
  const topped = (kind, x, u, size, top) => put(kind, x, top - KINDS[kind].tall * size, u, size);
  const between = (lo, hi) => lo + random() * (hi - lo);

  for (const [a, half, high] of GAPS) {
    const lip = lipAt(a);
    topped('rock', lip.x - lip.nx * 0.2, lip.u - lip.nu * 0.2, half * 0.95, WATER + high * 0.3);
    topped('rock', lip.x - lip.nx * 0.46 + between(-0.15, 0.15), lip.u - lip.nu * 0.46, half * 0.5, WATER + high * 0.16);
  }
  // Small ones in the very edge, so that the water breaks over it unevenly.
  for (const [a, size, top] of [[-1.15, 0.2, 0.035], [-0.66, 0.11, -0.01], [0.6, 0.13, -0.005], [1.2, 0.24, 0.05], [1.45, 0.12, 0.01], [-2.9, 0.22, 0.06], [2.9, 0.18, 0.03]]) {
    const lip = lipAt(a);
    topped('rock', lip.x - lip.nx * 0.03, lip.u - lip.nu * 0.03, size, WATER + top);
  }
  // Great blocks where the arms of the lip run out, so that no cut end of rock shows.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const lip = lipAt(side * 40);
      const size = between(0.8, 1.5);
      topped('rock', lip.x + side * between(0.3, 1.5), lip.u + between(-0.6, 1.6), size, WATER + between(-0.9, 0.3) - (i % 3) * 0.6);
    }
  }
  for (let i = 0; i < 620; i++) {
    const x = between(-3.6, 3.6);
    const u = between(END_U - 1.8, APEX_U + 1.6);
    const y = groundHeight(x, -u);
    if (y > WATER + 0.02 || y < WATER - 0.2 || u > APEX_U + 0.2 && Math.abs(x) < 1.5) continue;
    const size = 0.25 + random() ** 3 * 0.85;
    put(random() < 0.5 ? 'pebble' : 'rock', x, y - 0.018 - size * 0.012, u, 0);
    const last = out[out.length - 1];
    last.size = last.kind === 'rock' ? size * 0.14 : size;
  }
  for (let a = -8; a <= 8; a += 0.55) {
    const foot = strikeAt(a + between(-0.2, 0.2));
    if (random() < 0.5 || (Math.abs(a) < 2 && random() < 0.6)) continue;
    topped('rock', foot.x - foot.nx * between(0.15, 0.55), foot.u - foot.nu * between(0.15, 0.55), between(0.35, 0.9), POOL + between(0.12, 0.5));
  }
  for (let i = 0; i < 420; i++) {
    const side = random() < 0.5 ? -1 : 1;
    const u = APEX_U - 2.2 + random() ** 1.3 * 26;
    const x = riverCourse(u) + side * between(u < APEX_U + 8 ? 7.3 : 6.4, 10.8);
    const size = 0.35 + random() ** 2.2 * 1.3;
    const kind = random() < 0.2 ? 'boulder' : 'rock';
    // Because on a slope the ground under its middle would leave it hanging in the air.
    const wide = KINDS[kind].reach * size * 0.4;
    const y = Math.min(...[[0, 0], [wide, 0], [-wide, 0], [0, wide], [0, -wide]].map(([dx, dz]) => groundHeight(x + dx, -u + dz)));
    put(kind, x, y - KINDS[kind].tall * size * 0.3, u, size, (random() - 0.5) * 0.5);
  }
  for (let i = 0; i < 26; i++) {
    const u = APEX_U + between(8, 30);
    const size = between(0.5, 1.3);
    topped('rock', riverCourse(u) + between(-5, 5), u, size, POOL + between(0.12, 0.45) * size);
  }
  for (let i = 0, made = 0; i < 2600 && made < 240; i++) {
    const side = random() < 0.5 ? -1 : 1;
    const u = APEX_U + between(-2.6, 18);
    const x = riverCourse(u) + side * between(6.2, 11.5);
    if (underWater(x, -u, 0.12)) continue;
    made++;
    put(random() < 0.65 ? 'fern' : 'grass', x, groundHeight(x, -u) - 0.05, u, between(0.7, 1.5), 0);
  }
  return out;
}
