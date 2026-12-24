import { MOUTH, CROSS_STREETS, KERB, SHORE_ROAD, STREET_HALF, STREET_STEP, WALL_TOP, WALL_X, cityHeight, groundHeight, isMouth } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { inside } from './layout.js';
import { PROPS } from './props.js';
import { createWriter } from './writer.js';

const EDGE = 125;
const CANVAS = [[0.5, 0.09, 0.05], [0.08, 0.2, 0.34], [0.5, 0.34, 0.08], [0.1, 0.3, 0.24]];
const BIN = [[0.05, 0.14, 0.08], [0.09, 0.09, 0.1], [0.05, 0.1, 0.19], [0.34, 0.25, 0.04]];
const HULL = [[0.48, 0.47, 0.42], [0.09, 0.22, 0.32], [0.4, 0.11, 0.07], [0.14, 0.28, 0.2]];
const pick = (list, random) => list[Math.floor(random() * list.length)];

export function propPlaces(buildings, seed = 21) {
  const random = randomFrom(seed);
  const out = [];
  const put = (kind, x, z, yaw = 0, more = {}) => out.push({ kind, x, z, yaw, ...more });
  const free = (x, z) => !isMouth(x, z, 0.8) && !buildings.some((b) => inside({ x0: b.x0 - 0.6, x1: b.x1 + 0.6, z0: b.z0 - 0.6, z1: b.z1 + 0.6 }, x, z));
  for (let z = -112; z <= 114; z += 25) if (!isMouth(SHORE_ROAD.from - 0.55, z, 0.4)) put('lamp', SHORE_ROAD.from - 0.55, z, Math.PI / 2 * 3);
  for (let k = -2; k <= 2; k++) {
    const street = k * STREET_STEP;
    for (let x = 90; x < 128; x += 18) put('pole', x, street + STREET_HALF + 0.45, 0, { line: k });
    for (let x = 98; x < 128; x += 22) put('lamp', x, street - STREET_HALF - 0.45, Math.PI);
    for (let x = 85.5; x < 129; x += 5 + random() * 7) {
      const side = random() < 0.5 ? -1 : 1;
      const draw = random();
      const z = street + side * (STREET_HALF + 1.35);
      if (draw < 0.45) put('bin', x, street + side * (STREET_HALF + 0.5), side > 0 ? 0 : Math.PI, { tint: pick(BIN, random) });
      else if (draw < 0.65) put('scooter', x, street + side * (STREET_HALF + 0.55), Math.PI / 2 + (random() - 0.5) * 0.5, { tint: pick(CANVAS, random) });
      else if (draw < 0.85 && free(x, z)) put('planter', x, z - side * 0.55, 0);
    }
    for (const side of [-1, 1]) for (const x of [82.2, 83.6]) put('bollard', x, street + side * (STREET_HALF + 0.35));
    for (const z of [-3, -1.5, 0, 1.5, 3]) put('bollard', 67.5, street + z);
  }
  for (let z = -120; z < 120; z += 3) if (Math.abs(((z + 1.5 + 30) % 60) - 30) > 5.4) put('fence', WALL_X + 0.17, z + 1.5, 0, { up: 0.17 });
  for (let z = -108; z < 112; z += 13) if (free(66, z + 5)) put('bench', 61.9, z + 5, Math.PI / 2 * 3 + Math.PI);
  for (let z = -106; z < 112; z += 26) if (free(68, z)) put('bin', 70.9, z, Math.PI / 2, { tint: BIN[0] });
  for (const [x0, z0, rows, count] of [[31, -52, 3, 7], [28, 18, 3, 8]]) for (let i = 0; i < rows; i++) for (let j = 0; j < count; j++) {
    const [x, z] = [x0 + i * 4.4 + (random() - 0.5) * 0.4, z0 + j * 3.5 + (random() - 0.5) * 0.4];
    if (!free(x, z)) continue;
    if (random() < 0.86) put('parasol', x, z, random() * 6, { tint: CANVAS[(i + (z0 > 0 ? 2 : 0)) % 4] });
    for (const s of [-1, 1]) if (random() < 0.88) put('sunbed', x - 0.2, z + s * 0.75, Math.PI / 2 + (random() - 0.5) * 0.2);
  }
  for (let k = 0; k < 7; k++) put('rowboat', 17 + random() * 6, -98 + k * 5.5 + random() * 1.5, Math.PI / 2 + (random() - 0.5) * 0.7, { tint: HULL[k % 4], roll: (random() - 0.5) * 0.35 });
  put('rowboat', -26, 11, 0.8, { tint: HULL[2], roll: 0.06 });
  put('rowboat', -44, -16, 2.2, { tint: HULL[0], roll: -0.42 });
  put('fishingBoat', -30, 26, 1.05, { tint: HULL[1], roll: 0.44 });
  put('fishingBoat', 22, 98, 1.75, { tint: HULL[3], roll: -0.1 });
  return out;
}

function turnOf(yaw, roll = 0) {
  const [a, b, c, d] = [Math.sin(yaw / 2), Math.cos(yaw / 2), Math.sin(roll / 2), Math.cos(roll / 2)];
  return [-0 + 0 * d, a * d, b * c, b * d].map((v, i) => (i === 0 ? a * c : v));
}

export function createStreet({ pieces, herd, show, materials, buildings, signs }) {
  const places = propPlaces(buildings);
  const poles = [];
  for (const [kind, { size, mass, write }] of Object.entries(PROPS)) {
    const writer = createWriter({ instanced: true });
    const middle = [0, size[1] / 2, 0];
    writer.set({ middle, shade: 1 });
    write(writer);
    const flock = herd({ near: [writer.geometry()], change: 1e9, reach: size[1] > 3 ? 300 : 130, shadow: kind !== 'bollard' && kind !== 'sunbed' });
    for (const p of places.filter((one) => one.kind === kind)) {
      const lean = p.roll ? Math.abs(Math.sin(p.roll)) * size[0] * 0.2 : 0;
      const at = [p.x, groundHeight(p.x, p.z) + size[1] / 2 * Math.cos(p.roll ?? 0) + (p.up ?? 0) - lean * 0.4 - (p.roll ? 0.06 : 0), p.z];
      const id = flock.add({ kind, at, size, mass, turn: turnOf(p.yaw, p.roll) });
      if (p.tint) pieces.tint(id, p.tint);
      if (kind === 'pole') poles.push({ ...p, id, top: at[1] + size[1] / 2 });
    }
  }

  const still = createWriter();
  const wires = createWriter();
  const fixed = (kind, at, size) => ({ piece: pieces.add({ kind, at, size, mass: 0 }), middle: at });
  const kerbs = fixed('kerbs', [100, 3, 0], [90, 1, 250]);
  const random = randomFrom(3);
  const grey = () => { const v = 0.8 + random() * 0.28; return [0.35 * v, 0.345 * v, 0.33 * v]; };
  const stone = (x0, z0, x1, z1) => {
    const y = cityHeight((x0 + x1) / 2);
    still.set({ ...kerbs, color: grey(), kind: KIND.concrete, shade: 1 });
    still.box([Math.min(x0, x1), y - KERB - 0.05, Math.min(z0, z1)], [Math.max(x0, x1), y + 0.012 + random() * 0.006, Math.max(z0, z1)]);
  };
  const nearStreet = (z) => Math.abs(z - Math.round(z / STREET_STEP) * STREET_STEP);
  for (let z = -EDGE; z < EDGE; z += 1) {
    if (nearStreet(z + 0.5) > MOUTH.half) stone(SHORE_ROAD.from - 0.13, z + 0.006, SHORE_ROAD.from + 0.02, z + 0.994);
    if (nearStreet(z + 0.5) < STREET_HALF) continue;
    stone(SHORE_ROAD.to - 0.02, z + 0.006, SHORE_ROAD.to + 0.13, z + 0.994);
    for (const { from, to } of CROSS_STREETS.slice(0, 2)) {
      stone(from - 0.13, z + 0.006, from + 0.02, z + 0.994);
      stone(to - 0.02, z + 0.006, to + 0.13, z + 0.994);
    }
  }
  for (let k = -2; k <= 2; k++) for (const side of [-1, 1]) for (let x = SHORE_ROAD.to; x < 190; x += 1) {
    if (CROSS_STREETS.some(({ from, to }) => x + 0.5 > from && x + 0.5 < to)) continue;
    const z = k * STREET_STEP + side * STREET_HALF;
    stone(x + 0.006, z - (side > 0 ? 0.02 : 0.13), x + 0.994, z + (side > 0 ? 0.13 : 0.02));
  }
  const cover = (x, z, square) => {
    const y = groundHeight(x, z) + 0.012;
    still.set({ ...kerbs, color: [0.1, 0.095, 0.09], kind: KIND.metal, shade: 0.9 });
    if (square) {
      still.box([x - 0.22, y - 0.02, z - 0.3], [x + 0.22, y, z + 0.3], 'Y');
      still.set({ color: [0.012, 0.012, 0.012], shade: 0.2 });
      for (let s = -0.24; s < 0.25; s += 0.08) still.box([x - 0.17, y, z + s - 0.02], [x + 0.17, y + 0.002, z + s + 0.02], 'Y');
      return;
    }
    still.lathe([x, y - 0.02, z], [[0.39, 0], [0.37, 0.022], [0.35, 0.022], [0.345, 0.012], [0.335, 0.02], [0, 0.02]], 26);
    still.set({ color: [0.04, 0.038, 0.036] });
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (i * i + j * j < 10) still.box([x + i * 0.085 - 0.024, y, z + j * 0.085 - 0.024], [x + i * 0.085 + 0.024, y + 0.002, z + j * 0.085 + 0.024], 'Y');
  };
  for (let k = -2; k <= 2; k++) {
    for (const x of [92, 111, 145]) cover(x + random() * 5, k * STREET_STEP + (random() - 0.5) * 2.4, false);
    for (const x of [87, 108, 126]) for (const side of [-1, 1]) cover(x, k * STREET_STEP + side * (STREET_HALF - 0.33), true);
    cover(SHORE_ROAD.from + 3 + random() * 3, k * STREET_STEP + 21, false);
  }

  const wire = (a, b, sag, r = 0.012) => {
    const middle = [0, 1, 2].map((c) => (a[c] + b[c]) / 2);
    const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    wires.set({ piece: pieces.add({ kind: 'wire', at: middle, size: [Math.abs(a[0] - b[0]), sag + 0.1, Math.abs(a[2] - b[2])], mass: span * 0.4 }), middle, color: [0.02, 0.02, 0.022], kind: KIND.rubber, shade: 1 });
    wires.tube(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }), r, 4);
  };
  for (const [i, pole] of poles.entries()) {
    const next = poles[i + 1];
    const tip = (p, dx, down) => [p.x, p.top - 0.45 - down, p.z + dx];
    if (next?.line === pole.line) for (const dx of [-0.05, 0.05]) for (const [down, sag] of [[0, 0.45], [0.75, 0.6]]) wire(tip(pole, dx, down), tip(next, dx * 1.5, down), sag + dx * 2);
    for (const b of buildings) {
      const [bx, bz] = [Math.min(b.x1 - 0.5, Math.max(b.x0 + 0.5, pole.x)), pole.z > (b.z0 + b.z1) / 2 ? b.z1 : b.z0];
      if (Math.hypot(bx - pole.x, bz - pole.z) < 13 && b.family !== 'kiosk') wire(tip(pole, 0, 0.8), [bx, b.ground + Math.min(b.height - 0.5, 5.2), bz], 0.35, 0.009);
    }
  }

  const posts = createWriter();
  const faces = createWriter({ extra: 4 });
  for (let k = -2; k <= 2; k++) for (const [x, side, name] of [[86.4, 1, 'limit'], [128.5, -1, 'stop'], [104, 1, 'parking'], [118, -1, 'none']]) {
    const z = k * STREET_STEP + side * (STREET_HALF + 0.42);
    const at = [x, cityHeight(x) + 1.3, z];
    const pen = { piece: pieces.add({ kind: 'road sign', at, size: [0.6, 2.7, 0.6], mass: 18 }), middle: at, shade: 1 };
    const y = cityHeight(x);
    posts.set({ ...pen, color: [0.33, 0.34, 0.34], kind: KIND.metal }).tube([[x, y, z], [x + 0.01, y + 2.75, z]], 0.03, 8);
    const way = side > 0 ? -1 : 1;
    const disc = (out, writer, r) => {
      const first = Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        const [u, v] = [Math.cos(a), Math.sin(a)];
        const [p, q, s, t] = signs.cells[signs.signs[name]];
        return writer.point([x + out * way, y + 2.4 + v * r, z + u * r], [Math.sign(out) * way, 0, 0], 1, writer === faces ? [(p + s) / 2 - u * way * (s - p) * 0.49, (q + t) / 2 + v * (t - q) * 0.49, 0, 0] : null);
      });
      for (let i = 1; i < 23; i++) if (Math.sign(out) * way < 0) writer.triangle(first[0], first[i], first[i + 1]); else writer.triangle(first[0], first[i + 1], first[i]);
    };
    faces.set({ ...pen, color: [1, 1, 1], kind: 0 });
    disc(0.045, faces, 0.3);
    posts.set({ color: [0.3, 0.31, 0.31] });
    disc(0.035, posts, 0.3);
  }
  show(still, materials.solid, { shadow: false, reach: 320 });
  show(wires, materials.solid, { reach: 230 });
  show(posts, materials.solid, { reach: 230 });
  show(faces, materials.printed, { shadow: false, reach: 230 });
  return { places, wallTop: WALL_TOP };
}
