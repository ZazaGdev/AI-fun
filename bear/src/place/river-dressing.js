import { groundHeight, riverCourse, underWater } from './ground-height.js';
import { KINDS } from './layout.js';
import { clamp, randomFrom } from './noise.js';
import { END_U } from './path.js';
import { APEX_U, GAPS, WATER, lipAt } from './river-shape.js';

const DROWNS = ['fern', 'shrub', 'grass', 'cone', 'bark', 'branch', 'roots'];

// The forest's own stones and logs would stand across the curtains, so the falls are dressed only from here.
const onFalls = (thing) => KINDS[thing.kind].hard && Math.abs(thing.x) < 7.2 && -thing.z > APEX_U - 0.6 && -thing.z < APEX_U + 9.5;

export const inRiver = (thing) => onFalls(thing) || (DROWNS.includes(thing.kind) && underWater(thing.x, thing.z, 0.015));

// A stone laid into the slope it lies on, sunk by more than a third, so that no side of it hangs in the air.
export function settled(kind, x, u, size, turn) {
  const k = KINDS[kind];
  const reach = k.reach * size * 0.5;
  const z = -u;
  const at = (dx, dz) => groundHeight(x + dx, z + dz);
  const gx = (at(reach, 0) - at(-reach, 0)) / (2 * reach);
  const gz = (at(0, reach) - at(0, -reach)) / (2 * reach);
  const pitch = Math.atan(clamp(gx * Math.cos(turn) - gz * Math.sin(turn), -1, 1));
  const tilt = -Math.atan(clamp(gx * Math.sin(turn) + gz * Math.cos(turn), -1, 1));
  let y = at(0, 0) - k.tall * size * 0.38;
  for (let i = 0; i < 8; i++) {
    const [dx, dz] = [Math.cos(i * Math.PI / 4) * reach, Math.sin(i * Math.PI / 4) * reach];
    const plane = clamp(gx, -1.55, 1.55) * dx + clamp(gz, -1.55, 1.55) * dz;
    y = Math.min(y, at(dx, dz) - plane - k.tall * size * 0.12);
  }
  return { y, pitch, tilt };
}

export function riverDressing(seed = 57) {
  const random = randomFrom(seed);
  const out = [];
  const put = (kind, x, y, u, size, pitch = (random() - 0.5) * 0.3, turn = random() * Math.PI * 2, tilt = 0) => {
    const k = KINDS[kind];
    out.push({ kind, x, z: -u, y, size, turn, pitch, tilt, model: k.models[Math.floor(random() * k.models.length)] });
  };
  const between = (lo, hi) => lo + random() * (hi - lo);
  const lay = (kind, x, u, size) => {
    const turn = random() * Math.PI * 2;
    const at = settled(kind, x, u, size, turn);
    put(kind, x, at.y, u, size, at.pitch, turn, at.tilt);
  };
  const topped = (kind, x, u, size, top) => put(kind, x, top - KINDS[kind].tall * size, u, size);
  // Set back from the lip by its own width, so that none juts out over the fall.
  const onLip = (a, size, top, back = 0) => {
    const lip = lipAt(a);
    const inland = back + KINDS.rock.reach * size * 0.5;
    topped('rock', lip.x - lip.nx * inland, lip.u - lip.nu * inland, size, WATER + top);
  };

  for (const [a, half, high] of GAPS) {
    onLip(a, half * 0.8, high * 0.3);
    onLip(a + between(-0.2, 0.2), half * 0.45, high * 0.16, 0.3);
  }
  // Small ones in the very edge, so that the water breaks over it unevenly.
  for (const [a, size, top] of [[-2.15, 0.14, 0.035], [-0.62, 0.09, -0.012], [0.66, 0.11, -0.008], [2.2, 0.16, 0.04]]) onLip(a, size, top, -0.06);
  for (const side of [-1, 1]) {
    for (const [x, ahead, size] of [[5.3, 7.2, 1.25], [5.9, 6.2, 0.9], [4.8, 7.95, 0.75], [6.4, 8, 1.1], [5.1, 6.1, 0.45]]) lay('rock', side * x, APEX_U + ahead, size);
    for (let i = 0; i < 7; i++) lay('rock', side * between(8.6, 10.4), APEX_U + between(6.5, 10), between(0.8, 1.5));
  }
  for (let i = 0; i < 260; i++) {
    const x = between(-3.6, 3.6);
    const u = between(END_U - 1.8, APEX_U + 1.6);
    const y = groundHeight(x, -u);
    if (y > WATER + 0.02 || y < WATER - 0.2 || u > APEX_U + 0.2 && Math.abs(x) < 1.5) continue;
    const size = 0.25 + random() ** 3 * 0.85;
    put('pebble', x, y - 0.018 - size * 0.012, u, size);
  }
  for (let i = 0; i < 270; i++) {
    const side = random() < 0.5 ? -1 : 1;
    const u = APEX_U - 2.2 + random() ** 1.3 * 26;
    const x = riverCourse(u) + side * between(u < APEX_U + 9 ? 7.4 : 5.6, 10.8);
    const size = 0.35 + random() ** 2.2 * 1.3;
    lay(random() < 0.05 ? 'boulder' : 'rock', x, u, size);
  }
  for (const [x, ahead, size] of [[-3.4, 10.6, 1.7], [-1.9, 12.2, 1.25], [-4.6, 12.8, 1.9], [-0.7, 14.4, 1.1], [2.6, 10.9, 1.5], [1.5, 13.1, 1.3], [3.9, 12.4, 2], [0.9, 15.8, 1.4], [-2.8, 15.2, 1.7], [3.2, 16.6, 1.8], [-4.9, 17.5, 2], [-1.4, 18.6, 1.3], [1.9, 20.4, 1.7]]) {
    lay('rock', riverCourse(APEX_U + ahead) + x, APEX_U + ahead, size);
  }
  for (let i = 0; i < 26; i++) {
    const u = APEX_U + between(14, 32);
    lay('rock', riverCourse(u) + between(-5, 5), u, between(0.9, 1.9));
  }
  for (let i = 0, made = 0; i < 2600 && made < 130; i++) {
    const side = random() < 0.5 ? -1 : 1;
    const u = APEX_U + between(-2.6, 18);
    const x = riverCourse(u) + side * between(6.2, 11.5);
    if (underWater(x, -u, 0.12)) continue;
    made++;
    put(random() < 0.65 ? 'fern' : 'grass', x, groundHeight(x, -u) - 0.05, u, between(0.7, 1.5), 0);
  }
  return out;
}
