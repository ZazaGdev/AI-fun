import { CRATER } from '../blast/crater.js';
import { CROSS, HARBOUR, HIT, KERB, LANES, MAIN, PIER, ROAD_END, SHORE_ROAD, SQUARE, STREET_HALF, TERRACE, WALL_X, cityHeight, groundHeight, isRoad } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { fallsAt } from '../damage/walls.js';
import { SHAKEN, markShaken } from '../materials/shaken.js';
import { KIND } from '../materials/solid.js';
import { inside } from './layout.js';
import { PROPS } from './props.js';
import { slopePlan, writeSlope } from './slope.js';
import { STALLS } from './square.js';
import { createWriter } from './writer.js';

const CANVAS = [[0.5, 0.09, 0.05], [0.08, 0.2, 0.34], [0.5, 0.34, 0.08], [0.1, 0.3, 0.24]];
const BIN = [[0.05, 0.14, 0.08], [0.09, 0.09, 0.1], [0.05, 0.1, 0.19], [0.34, 0.25, 0.04]];
const CRATE = [[0.34, 0.22, 0.1], [0.08, 0.2, 0.3], [0.4, 0.09, 0.05]];
const HULL = [[0.48, 0.47, 0.42], [0.09, 0.22, 0.32], [0.4, 0.11, 0.07], [0.14, 0.28, 0.2]];
const pick = (list, random) => list[Math.floor(random() * list.length)];
export const CHURCH_PLOT = { x0: 155, x1: 179, z0: -27, z1: -2 };
export const FOUNTAIN = { x: 138, z: 14 };
export const facing = (x, z) => Math.atan2(-x, -z);

export function propPlaces(buildings, seed = 21) {
  const random = randomFrom(seed);
  const out = [];
  const put = (kind, x, z, yaw = 0, more = {}) => out.push({ kind, x, z, yaw, ...more });
  const free = (x, z, room = 0.6) => !buildings.some((b) => inside({ x0: b.x0 - room, x1: b.x1 + room, z0: b.z0 - room, z1: b.z1 + room }, x, z));
  const along = (from, to, step, each) => {
    for (let v = from; v <= to; v += step) each(v);
  };
  const onFootpath = (kind, x, z, yaw, more) => {
    if (!isRoad(x, z) && free(x, z, 0.35) && !inside(SQUARE, x, z)) put(kind, x, z, yaw, more);
  };

  along(-190, 195, 25, (z) => put('lamp', SHORE_ROAD.from - 0.55, z, facing(1, 0)));
  for (const side of [-1, 1]) {
    const z = MAIN.z + side * (MAIN.half + 0.6);
    for (const [from, to] of [[88 + side * 3, 119], [186 + side * 4, 308]]) along(from, to, 21, (x) => onFootpath('lamp', x, z, facing(0, -side)));
    along(318 + side * 6, ROAD_END - 4, 24, (x) => put('lamp', x, z, facing(0, -side)));
    for (const [from, to] of [[93, 117], [190, 292]]) along(from + side * 2, to, 11.5, (x) => put('tree', x, MAIN.z + side * (MAIN.half + 0.45)));
  }
  for (const [i, c] of CROSS.entries()) {
    const side = i % 2 ? 1 : -1;
    along(-188 + i * 7, 195, 29, (z) => onFootpath('lamp', c + side * (STREET_HALF + 0.55), z, facing(-side, 0)));
  }
  for (const [i, lane] of LANES.entries()) {
    along(91, 292, 23, (x) => onFootpath('pole', x, lane + STREET_HALF + 0.45, Math.PI / 2, { line: i }));
    along(103, 292, 31, (x) => onFootpath('lamp', x, lane - STREET_HALF - 0.45, facing(0, 1)));
  }
  for (const street of [...LANES, MAIN.z]) {
    const half = street === MAIN.z ? MAIN.half : STREET_HALF;
    for (let x = 85.5; x < 294; x += 6 + random() * 10) {
      const side = random() < 0.5 ? -1 : 1;
      const draw = random();
      const z = street + side * (half + 0.5);
      if (draw < 0.4) onFootpath('bin', x, z, facing(0, -side), { tint: pick(BIN, random) });
      else if (draw < 0.62) onFootpath('scooter', x, z, Math.PI / 2 + (random() - 0.5) * 0.5, { tint: pick(CANVAS, random) });
      else if (draw < 0.85) onFootpath('planter', x, street + side * (half + 1.15), 0);
    }
  }
  for (const street of [...LANES, MAIN.z]) {
    const half = street === MAIN.z ? MAIN.half : STREET_HALF;
    for (const side of [-1, 1]) for (const x of [82.2, 83.6]) put('bollard', x, street + side * (half + 0.35));
  }

  for (let z = -213; z < 213; z += 3) {
    const middle = z + 1.5;
    const gap = middle < HARBOUR.z0 && [...LANES, MAIN.z].some((c) => Math.abs(middle - c) < 2);
    if (!gap && Math.abs(middle - (PIER.z0 + PIER.z1) / 2) > 3.5) put('fence', WALL_X + 0.17, middle, 0, { up: 0.17 });
  }
  along(-190, 190, 13, (z) => put('bench', 61.9, z + 5, facing(-1, 0)));
  along(-184, 190, 26, (z) => put('bin', 70.9, z, Math.PI / 2, { tint: BIN[0] }));
  along(-176, 192, 33, (z) => put('planter', 68.5, z + 2, 0));

  for (const [x0, z0, rows, count] of [[31, -52, 3, 7], [28, 18, 3, 8]]) for (let i = 0; i < rows; i++) for (let j = 0; j < count; j++) {
    const [x, z] = [x0 + i * 4.4 + (random() - 0.5) * 0.4, z0 + j * 3.5 + (random() - 0.5) * 0.4];
    if (random() < 0.7) put('parasol', x, z, random() * 6, { tint: CANVAS[(i + (z0 > 0 ? 2 : 0)) % 4] });
    for (const s of [-1, 1]) if (random() < 0.75) put('sunbed', x - 0.2, z + s * 0.75, Math.PI / 2 + (random() - 0.5) * 0.2);
  }
  for (let k = 0; k < 7; k++) put('rowboat', 17 + random() * 6, -128 + k * 5.5 + random() * 1.5, Math.PI / 2 + (random() - 0.5) * 0.7, { tint: HULL[k % 4], roll: (random() - 0.5) * 0.35 });
  for (let k = 0; k < 5; k++) put('fishingBoat', 52.5 - (k % 2) * 13, HARBOUR.z0 + 9 + k * 10.5, (random() - 0.5) * 0.25 + (k % 2 ? Math.PI : 0), { tint: HULL[(k + 1) % 4], afloat: -0.55 });
  for (let k = 0; k < 9; k++) put('rowboat', 25 + random() * 27, Math.min(144.5, HARBOUR.z0 + 5 + random() * 50), random() * 6.28, { tint: HULL[k % 4], afloat: -0.2 });

  for (const x of [128, 137, 146]) put('tree', x, -23.5);
  for (const x of [128, 137, 146, 155, 164, 173]) put('tree', x, 31);
  for (const z of [-16, 24]) put('tree', 127, z);
  put('tree', 172, 18);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.5;
    put('bench', FOUNTAIN.x + Math.cos(a) * 6.5, FOUNTAIN.z + Math.sin(a) * 5.5, facing(-Math.cos(a), -Math.sin(a)));
  }
  const tables = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const [x, z] = [130.5 + i * 6.3 + (random() - 0.5), -18.3 + j * 4.8 + (random() - 0.5)];
    tables.push([x, z]);
    if ((i + j) % 2 === 0) put('parasol', x, z, random() * 6, { tint: CANVAS[i % 4] });
  }
  tables.push([149.6, 17.6], [154.4, 17.2], [150.2, 21.8], [154.8, 21.6]);
  for (const [x, z] of tables) {
    put('table', x, z, random() * 3);
    const first = random() * 6.28;
    for (let k = 0; k < 2 + (random() < 0.45 ? 1 : 0); k++) {
      const a = first + k * 2.5 + (random() - 0.5) * 0.9;
      const r = 0.68 + random() * random() * 0.55;
      put('chair', x + Math.cos(a) * r, z + Math.sin(a) * r, facing(-Math.cos(a), -Math.sin(a)) + (random() - 0.5) * 0.7);
    }
  }
  for (const [x, z, yaw] of [[146.4, -8.4, -1.3], [132, -5.6, 0.2], [146.6, 16.4, 1.9]]) put('menu', x, z, yaw);
  for (const [x, z] of [[127.7, -20.8], [146.6, -20.6], [146.5, -12.5], [157.8, 15.2], [146.6, 24.4], [157.9, 24.3]]) put('planter', x, z, 0);
  for (const { x, z } of STALLS) {
    for (let k = 0; k < 7; k++) {
      const [cx, cz] = [x - 1 + (k % 3) * 0.75 + (random() - 0.5) * 0.15, z - 1.35 - (k % 2) * 0.1];
      put('crate', cx, cz, (random() - 0.5) * 0.5, { up: Math.floor(k / 3) * 0.3, tint: CRATE[k % 3] });
    }
    for (let k = 0; k < 3; k++) put('crate', x - 0.7 + k * 0.68, z + (random() - 0.5) * 0.2, random() * 0.4, { up: 0.87, tint: CRATE[(k + 1) % 3] });
  }
  for (let k = 0; k < 17; k++) {
    const [a, r] = [0.3 + random() * 2.6 + (k % 3 === 0 ? 3.3 : 0), 4.1 + random() * 2.6];
    const [x, z] = [FOUNTAIN.x + Math.cos(a) * r, FOUNTAIN.z - Math.sin(a) * r];
    put('pigeon', x, z, random() * 6.28, { tint: [[0.17, 0.18, 0.2], [0.26, 0.25, 0.25], [0.09, 0.09, 0.11]][k % 3] });
  }
  for (const [x, z, high] of [[50, 151.3, 3], [48.9, 151.4, 2], [28.4, 151.2, 4], [27.3, 151.35, 1], [11.5, 148.7, 2], [-7, 152.4, 3]]) {
    for (let k = 0; k < high; k++) put('crate', x + (random() - 0.5) * 0.08, z + (random() - 0.5) * 0.08, (random() - 0.5) * 0.4, { base: PIER.y, up: k * 0.3, tint: CRATE[(k + Math.floor(x)) % 3 === 0 ? 1 : 0] });
  }
  put('plane', 152.2, -21.4);
  put('plane', 126.6, 29.6);
  for (let z = SQUARE.z0 + 2; z < SQUARE.z1 - 1; z += 2.6) {
    if (Math.abs(z - MAIN.z) < MAIN.half + 1) continue;
    put('bollard', SQUARE.x0 + 0.4, z);
    if (z > CHURCH_PLOT.z1) put('bollard', SQUARE.x1 - 0.4, z);
  }
  for (const [x, z] of [[126, -10], [127, 16], [152, 18], [169, 14], [154, -2.5], [150, 33]]) put('lamp', x, z, facing(150 - x, 4 - z));
  for (const [x, z] of [[145, 24], [163, 14], [132, 29]]) put('bin', x, z, random() * 6, { tint: BIN[1] });
  for (const [x, z] of [[176, 11], [176, -1.5], [125.5, -2], [125.5, 10]]) put('planter', x, z, 0);

  for (const z of [8, 17, 26, 35]) put('bench', TERRACE.x0 + 4.2, z, facing(-1, 0));
  for (const z of [4, 38]) put('planter', TERRACE.x0 + 1.4, z, 0);
  return out;
}

function turnOf(yaw, roll = 0) {
  const [a, b, c, d] = [Math.sin(yaw / 2), Math.cos(yaw / 2), Math.sin(roll / 2), Math.cos(roll / 2)];
  return [a * c, a * d, b * c, b * d];
}

function kerbsAndCovers(still, kerbs, struck) {
  const random = randomFrom(3);
  const penAt = (x, z) => (Math.hypot(x - HIT.x, z - HIT.z) < CRATER.reach ? struck : kerbs);
  const grey = () => { const v = 0.8 + random() * 0.28; return [0.35 * v, 0.345 * v, 0.33 * v]; };
  const edge = (axis, at, out, from, to) => {
    for (let v = from; v < to - 0.5; v += 1) {
      const probe = at + out * 0.35;
      const [px, pz] = axis === 'x' ? [v + 0.5, probe] : [probe, v + 0.5];
      if (isRoad(px, pz)) continue;
      const y = cityHeight(px);
      const [a, b] = out > 0 ? [at - 0.02, at + 0.13] : [at - 0.13, at + 0.02];
      still.set({ ...penAt(px, pz), color: grey(), kind: KIND.concrete, shade: 1 });
      const top = y + 0.012 + random() * 0.006;
      if (axis === 'x') still.box([v + 0.006, y - KERB - 0.05, a], [v + 0.994, top, b], 'xXYzZ');
      else still.box([a, y - KERB - 0.05, v + 0.006], [b, top, v + 0.994], 'xXYzZ');
    }
  };
  edge('z', SHORE_ROAD.from, -1, -200, 200);
  edge('z', SHORE_ROAD.to, 1, -200, 200);
  for (const c of CROSS) for (const side of [-1, 1]) edge('z', c + side * STREET_HALF, side, -200, 200);
  for (const c of LANES) for (const side of [-1, 1]) edge('x', c + side * STREET_HALF, side, SHORE_ROAD.to, CROSS.at(-1));
  for (const side of [-1, 1]) for (const [from, to] of [[SHORE_ROAD.to, SQUARE.x0 - 2.5], [SQUARE.x1 + 0.5, 312.5]]) edge('x', MAIN.z + side * MAIN.half, side, from, to);

  const cover = (x, z, square) => {
    const y = groundHeight(x, z) + 0.012;
    // Not the metal surface, which mirrors the low sky and leaves pale ovals on the road.
    still.set({ ...penAt(x, z), color: [0.075, 0.07, 0.065], kind: KIND.concrete, shade: 0.9 });
    if (square) {
      still.box([x - 0.3, y - 0.05, z - 0.22], [x + 0.3, y, z + 0.22], 'Y');
      still.set({ color: [0.012, 0.012, 0.012], shade: 0.2 });
      for (let s = -0.24; s < 0.25; s += 0.08) still.box([x + s - 0.02, y, z - 0.17], [x + s + 0.02, y + 0.002, z + 0.17], 'Y');
      return;
    }
    still.lathe([x, y - 0.02, z], [[0.39, 0], [0.37, 0.022], [0.35, 0.022], [0.345, 0.012], [0.335, 0.02], [0, 0.02]], 22);
  };
  for (const c of [...LANES, MAIN.z]) {
    for (const x of [92, 111, 145, 205, 262]) if (isRoad(x, c)) cover(x + random() * 5, c + (random() - 0.5) * 2.4, false);
    const half = c === MAIN.z ? MAIN.half : STREET_HALF;
    for (const x of [87, 108, 134, 168, 214, 252, 283]) for (const side of [-1, 1]) if (isRoad(x, c)) cover(x, c + side * (half - 0.33), true);
  }
  for (const c of CROSS) for (const z of [-140, -85, -30, 38, 90, 145]) cover(c + (random() - 0.5) * 3, z, false);
}

// Written as quads, because these walls follow the slope and axis-aligned boxes would step.
function hillWalls(still, pen) {
  const stretch = (x0, x1, z, thick, high, y0, y1, foot = 0.4) => {
    const [a, b] = [z - thick / 2, z + thick / 2];
    still.quad([[x0, y0 + high, a], [x1, y1 + high, a], [x1, y1 + high, b], [x0, y0 + high, b]], [0, 1, 0]);
    for (const [zz, out] of [[a, -1], [b, 1]]) still.quad([[x0, y0 - foot, zz], [x1, y1 - foot, zz], [x1, y1 + high, zz], [x0, y0 + high, zz]], [0, 0, out]);
    for (const [x, y, out] of [[x0, y0, -1], [x1, y1, 1]]) still.quad([[x, y - foot, a], [x, y - foot, b], [x, y + high, b], [x, y + high, a]], [out, 0, 0]);
  };
  still.set({ ...pen, color: [0.33, 0.29, 0.23], kind: KIND.rock, shade: 1 });
  for (const side of [-1, 1]) {
    const z = MAIN.z + side * (MAIN.half + 1.4);
    for (let x = 314; x < ROAD_END - 1; x += 2) stretch(x, x + 1.96, z, 0.4, 0.75, cityHeight(x), cityHeight(x + 1.96), 1.2);
  }
  const { x0, x1, z0, z1, y } = TERRACE;
  const box = (a, b) => still.box(a, b);
  still.set({ color: [0.36, 0.31, 0.24] });
  box([x0 - 0.35, y - 9, z0 - 0.35], [x0 + 0.1, y - 0.02, z1 + 0.35]);
  for (const z of [z0, z1]) box([x0 + 0.1, y - 9, z - 0.3], [x1, y - 0.02, z + 0.3]);
  box([x1 - 0.1, y - 3, z0 - 0.3], [x1 + 0.35, y - 0.02, z1 + 0.3]);
  still.set({ color: [0.44, 0.4, 0.33], kind: KIND.concrete });
  for (let z = z0; z < z1 - 0.1; z += 2) {
    box([x0 - 0.3, y, z + 0.02], [x0 + 0.05, y + 0.82, z + 0.3]);
    box([x0 - 0.42, y + 0.82, z + 0.01], [x0 + 0.17, y + 0.96, z + 1.99]);
    box([x0 - 0.2, y + 0.3, z + 0.3], [x0 - 0.06, y + 0.42, z + 2]);
  }
}

export function createStreet({ pieces, herd, show, materials, buildings, signs }) {
  const places = propPlaces(buildings);
  const poles = [];
  for (const [kind, { size, mass, write }] of Object.entries(PROPS)) {
    const mine = places.filter((one) => one.kind === kind);
    if (!mine.length) continue;
    const writer = createWriter({ instanced: true });
    writer.set({ middle: [0, size[1] / 2, 0], shade: 1 });
    write(writer);
    const flock = herd({ near: [writer.geometry()], change: 1e9, reach: size[1] > 3 ? 420 : 170, shadow: kind !== 'bollard' && kind !== 'sunbed' });
    for (const p of mine) {
      const lean = p.roll ? Math.abs(Math.sin(p.roll)) * size[0] * 0.2 : 0;
      const base = p.base ?? p.afloat ?? groundHeight(p.x, p.z);
      const at = [p.x, base + size[1] / 2 * Math.cos(p.roll ?? 0) + (p.up ?? 0) - lean * 0.4 - (p.roll ? 0.06 : 0), p.z];
      const id = flock.add({ kind, at, size, mass, turn: turnOf(p.yaw, p.roll) });
      if (p.tint) pieces.tint(id, p.tint);
      if (kind === 'lamp' || kind === 'pole') markShaken(pieces, id, SHAKEN[kind]);
      if (kind === 'pole') poles.push({ ...p, id, top: at[1] + size[1] / 2 });
    }
  }

  const still = createWriter();
  const wires = createWriter();
  const fixed = (kind, at, size) => ({ piece: pieces.add({ kind, at, size, mass: 0 }), middle: at });
  // A piece of their own at the hit, so that the strike takes them with the ground they lie on.
  const atHit = fixed('kerbs at the hit', [HIT.x, 6, HIT.z], [CRATER.reach * 2, 1, CRATER.reach * 2]);
  kerbsAndCovers(still, fixed('kerbs', [190, 6, 0], [220, 1, 400]), atHit);
  hillWalls(still, fixed('hill walls', [370, 30, 10], [110, 20, 50]));
  writeSlope(still, fixed('garden walls', [363, 27, 12], [70, 24, 128]), slopePlan());

  const wire = (a, b, sag, r = 0.012) => {
    const middle = [0, 1, 2].map((c) => (a[c] + b[c]) / 2);
    const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const id = pieces.add({ kind: 'wire', at: middle, size: [Math.abs(a[0] - b[0]), sag + 0.1, Math.abs(a[2] - b[2])], mass: span * 0.4 });
    // A wire is too dark to take a tint, so its place in the table holds which way it runs, for the swing.
    pieces.tint(id, [(b[0] - a[0]) / 2, (b[2] - a[2]) / 2, 0]);
    markShaken(pieces, id, SHAKEN.wire);
    wires.set({ piece: id, middle, color: [0.02, 0.02, 0.022], kind: KIND.rubber, shade: 1 });
    wires.tube(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }), r, 3);
    return id;
  };
  for (const [i, pole] of poles.entries()) {
    const next = poles[i + 1];
    const tip = (p, dz, down) => [p.x, p.top - 0.45 - down, p.z + dz];
    if (next?.line === pole.line && next.x - pole.x < 50) for (const dz of [-0.75, -0.35, 0.35, 0.75]) wire(tip(pole, dz, 0), tip(next, dz, 0), 0.4 + dz * 0.1);
    for (const b of buildings) {
      const [bx, bz] = [Math.min(b.x1 - 0.5, Math.max(b.x0 + 0.5, pole.x)), pole.z > (b.z0 + b.z1) / 2 ? b.z1 : b.z0];
      if (Math.hypot(bx - pole.x, bz - pole.z) >= 11 || b.family === 'kiosk') continue;
      const up = Math.min(b.height - 0.5, 5.2);
      const id = wire(tip(pole, 0, 0.8), [bx, b.ground + up, bz], 0.35, 0.009);
      if (b.detailed && b.fate && b.fate.standsTo(bx, bz) < up) pieces.list[id].falls = fallsAt([bx, 0, bz]);
    }
  }

  const posts = createWriter();
  const faces = createWriter({ extra: 4 });
  const posted = [[86.4, 9.95, 'limit', 1], [112, -1.95, 'parking', -1], [190, -1.95, 'stop', -1], [252, 9.95, 'limit', 1]];
  for (const lane of LANES) posted.push([86.4, lane + 3.95, 'none', 1], [178, lane - 3.95, 'stop', -1], [243.5, lane + 3.95, 'parking', 1]);
  for (const [x, z, name, side] of posted) {
    const y = cityHeight(x);
    const at = [x, y + 1.3, z];
    const pen = { piece: pieces.add({ kind: 'road sign', at, size: [0.6, 2.7, 0.6], mass: 18 }), middle: at, shade: 1 };
    markShaken(pieces, pen.piece, SHAKEN.sign);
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
  show(still, materials.solid, { shadow: true, reach: 520 });
  show(wires, materials.solid, { reach: 260 });
  show(posts, materials.solid, { reach: 260 });
  show(faces, materials.printed, { shadow: false, reach: 260 });
  return { places };
}
