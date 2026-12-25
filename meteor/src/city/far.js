import { MAIN, ROAD_END, TERRACE, TOWN, groundHeight, onTerrace, scrubAt } from '../ground/height.js';
import { noise2, randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { windowLight } from './facade.js';
import { createWriter } from './writer.js';

const WALLS = [[0.48, 0.43, 0.34], [0.46, 0.44, 0.39], [0.44, 0.31, 0.21], [0.37, 0.37, 0.34], [0.47, 0.34, 0.25]];
const ROOFS = [[0.32, 0.14, 0.085], [0.27, 0.13, 0.09], [0.36, 0.18, 0.11], [0.3, 0.3, 0.29]];

// Kept open, because the first view looks from the terrace down over this strip to the town.
const inSight = (x, z) => x > TOWN.x1 && x < TERRACE.x1 + 8 && z > -55 && z < 85;
const offTheRoad = (x, z, room) => (x > ROAD_END + room || Math.abs(z - MAIN.z) > MAIN.half + room) && !onTerrace(x, z, room);

export function farHouses(seed = 71) {
  const random = randomFrom(seed);
  const out = [];
  for (let k = 0; k < 2400 && out.length < 360; k++) {
    const beside = k % 3 === 0;
    const x = beside ? 88 + random() * 230 : TOWN.x1 + 8 + random() ** 1.5 * 340;
    const z = beside ? (random() < 0.5 ? -1 : 1) * (208 + random() * 200) : -560 + random() * 1120;
    const y = groundHeight(x, z);
    if (noise2(x * 0.012 + 4, z * 0.012) < -0.12 || y > 62) continue;
    const [w, d] = [7 + random() * 6, 7 + random() * 7];
    if (inSight(x, z) || !offTheRoad(x, z, Math.max(w, d) * 0.5 + 3)) continue;
    if (out.some((h) => Math.abs(h.x - x) < (h.w + w) / 2 + 3 && Math.abs(h.z - z) < (h.d + d) / 2 + 3)) continue;
    out.push({ x, z, y, w, d, floors: 1 + Math.floor(random() * 2.6), tint: random(), flat: random() < 0.12 });
  }
  return out;
}

function writeHouse(w, h, pieces) {
  const at = [h.x, h.y + h.floors * 1.5, h.z];
  const wall = WALLS[Math.floor(h.tint * 99) % WALLS.length];
  const roof = ROOFS[Math.floor(h.tint * 57) % ROOFS.length];
  w.set({ piece: pieces.add({ kind: 'far house', at, size: [h.w, h.floors * 3, h.d] }), middle: at, color: wall, kind: KIND.plaster, shade: 1 });
  const [x0, x1, z0, z1] = [h.x - h.w / 2, h.x + h.w / 2, h.z - h.d / 2, h.z + h.d / 2];
  const top = h.y + h.floors * 3;
  w.box([x0, h.y - 4, z0], [x1, top, z1], h.flat ? 'xXYzZ' : 'xXzZ');
  const dark = { color: [0.045, 0.05, 0.055], kind: KIND.smooth, shade: 0.7 };
  const pane = (low, high, face, side, along, f) => {
    const light = windowLight(Math.round(h.x * 7 + h.z * 13), f, side, along * 10);
    w.set(light ? { color: light > 0.9 ? [0.07, 0.11, 0.2] : [0.32, 0.19 - light * 0.08, 0.07 - light * 0.05], kind: KIND.glow, shade: 1 } : dark);
    w.box(low, high, face);
  };
  for (let f = 0; f < h.floors; f++) {
    const y = h.y + f * 3 + 0.95;
    for (let z = z0 + 1.4; z < z1 - 1; z += 2.7) pane([x0 - 0.03, y, z - 0.5], [x0 - 0.02, y + 1.3, z + 0.5], 'x', 0, z - z0, f);
    for (let x = x0 + 1.4; x < x1 - 1; x += 2.7) pane([x - 0.5, y, z0 - 0.03], [x + 0.5, y + 1.3, z0 - 0.02], 'z', 1, x - x0, f);
  }
  if (h.flat) return;
  const rise = h.w * 0.21;
  w.set({ color: roof, kind: KIND.tilesZ, shade: 1 });
  for (const s of [-1, 1]) w.quad([[h.x, top + rise, z0 - 0.4], [h.x, top + rise, z1 + 0.4], [h.x + s * (h.w / 2 + 0.4), top - 0.15, z1 + 0.4], [h.x + s * (h.w / 2 + 0.4), top - 0.15, z0 - 0.4]], [s * 0.42, 1, 0]);
  w.set({ color: wall, kind: KIND.plaster });
  for (const [z, n] of [[z0, -1], [z1, 1]]) {
    const ids = [[x0, top, z], [x1, top, z], [h.x, top + rise - 0.05, z]].map((p) => w.point(p, [0, 0, n]));
    if (n > 0) w.triangle(...ids); else w.triangle(ids[0], ids[2], ids[1]);
  }
}

function blob(w, [x, y, z], [rx, ry, rz], seed, color, rough, { across = 7, along = 5, down = 0.62, shade = null } = {}) {
  w.set({ color, shade: 1 });
  w.sheet((s, t) => {
    const [a, b] = [-(s % 1) * Math.PI * 2, t * Math.PI * down];
    const d = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)];
    const r = 1 + rough * (noise2(d[0] * 2.1 + seed, d[2] * 2.1 + d[1] * 1.7) + 0.6 * noise2(d[0] * 5 + seed, d[2] * 5 - d[1] * 4));
    return [x + d[0] * rx * r, y + d[1] * ry * r, z + d[2] * rz * r];
  }, across, along, { shade });
}

const GREENS = [[0.135, 0.152, 0.08], [0.12, 0.148, 0.1], [0.155, 0.145, 0.062], [0.085, 0.115, 0.05]];
const under = (s, t) => 1 - 0.5 * t * t;

// Several lobes, because one ball reads as a black bead from the hill.
function farPlant(w, random, [x, ground, z], size, tree) {
  const base = GREENS[Math.floor(random() * GREENS.length)];
  const tone = 0.8 + random() * 0.45;
  if (tree) {
    w.set({ color: [0.085, 0.065, 0.048], shade: 0.8 });
    w.tube([[x, ground - 0.4, z], [x + (random() - 0.5) * 0.3, ground + size * 0.75, z]], size * 0.085, 4);
  }
  const lobes = tree ? 3 + Math.floor(random() * 3) : 1 + Math.floor(random() * 2);
  for (let k = 0; k < lobes; k++) {
    const a = random() * 6.283;
    const off = k ? size * (tree ? 0.4 + random() * 0.35 : 0.6 + random() * 0.4) : 0;
    const wide = size * (tree ? 0.45 + random() * 0.22 : 0.55 + random() * 0.4) * (k ? 0.85 : 1.1);
    const high = tree ? wide * (0.75 + random() * 0.3) : wide * (0.45 + random() * 0.35);
    const up = tree ? size * (k ? 0.75 + random() * 0.55 : 1.15) : high * 0.25;
    const color = base.map((v) => v * tone * (0.88 + random() * 0.24));
    blob(w, [x + Math.cos(a) * off, ground + up, z + Math.sin(a) * off], [wide, high, wide * (0.75 + random() * 0.45)], random() * 90, color, tree ? 0.42 : 0.55, { across: 5, along: 3, down: tree ? 0.82 : 0.6, shade: under });
  }
}

export async function createFar({ pieces, show, materials }, say) {
  await say('Loading: planting the hills');
  const homes = farHouses();
  const houses = createWriter();
  for (const h of homes) writeHouse(houses, h, pieces);
  show(houses, materials.solid);

  const random = randomFrom(5);
  const fixed = { piece: pieces.add({ kind: 'scrub', at: [0, 0, 0], size: [1, 1, 1] }), middle: [0, 0, 0] };
  // Gardens, because bare white boxes on a bare hill read as dice.
  const gardens = createWriter();
  gardens.set({ ...fixed, kind: KIND.leafy });
  const sown = randomFrom(8);
  for (const h of homes) for (let k = 0; k < 4; k++) {
    const angle = sown() * 6.283;
    const [x, z] = [h.x + Math.cos(angle) * (h.w / 2 + 2 + sown() * 4), h.z + Math.sin(angle) * (h.d / 2 + 2 + sown() * 4)];
    if (offTheRoad(x, z, 3) && !inSight(x, z)) farPlant(gardens, sown, [x, groundHeight(x, z), z], 2 + sown() * 2, k < 3);
  }
  show(gardens, materials.solid, { shadow: false });
  for (const part of [0, 1, 2]) {
    const scrub = createWriter();
    scrub.set({ ...fixed, kind: KIND.leafy });
    for (let k = 0; k < 30000 && scrub.corners < 175000; k++) {
      const [x, z] = part === 0 ? [TOWN.x1 + 6 + random() ** 1.3 * 700, -900 + random() * 1800] : [-760 + random() * 1150, (part === 1 ? -1 : 1) * (330 + random() ** 1.3 * 700)];
      const y = groundHeight(x, z);
      const wild = scrubAt(x, z);
      if (y < 5 || random() > wild ** 1.5 + 0.02 || !offTheRoad(x, z, 4)) continue;
      if (inSight(x, z)) continue;
      if (part === 0 && homes.some((h) => Math.abs(h.x - x) < h.w * 0.5 + 1.5 && Math.abs(h.z - z) < h.d * 0.5 + 1.5)) continue;
      const tree = random() < (part === 0 ? 0.5 : 0.1) * wild;
      farPlant(scrub, random, [x, y, z], tree ? 1.8 + random() * 2.4 : 0.8 + random() ** 2 * 2.8, tree);
    }
    show(scrub, materials.solid, { shadow: false });
  }
  const rocks = createWriter();
  rocks.set({ ...fixed, kind: KIND.rock });
  for (let k = 0; k < 2600; k++) {
    const side = k % 2 ? 1 : -1;
    const [x, z] = [-740 + random() * 780, side * (315 + random() * 330)];
    const y = groundHeight(x, z);
    if (y < -3.5 || y > 13 || (y > 5 && random() < 0.5)) continue;
    const size = 0.8 + random() ** 3 * 7;
    blob(rocks, [x, y - size * 0.15, z], [size, size * (0.55 + random() * 0.4), size * (0.7 + random() * 0.5)], k * 3.1, [0.17, 0.155, 0.135].map((v) => v * (0.7 + random() * 0.5)), 0.34);
  }
  show(rocks, materials.solid, { shadow: false });
  return { homes };
}
