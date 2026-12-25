import { SQUARE, isRoad } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { DEEP, INDOORS, baysOf, createFace, floorAt, sidesOf } from './facade.js';
import { FLOOR, inside } from './layout.js';
import { shopFront, rooms } from './shops.js';
import { roofOf } from './roofs.js';

const WALLS = [[0.62, 0.52, 0.36], [0.6, 0.36, 0.24], [0.66, 0.62, 0.53], [0.52, 0.57, 0.55], [0.63, 0.46, 0.3], [0.7, 0.68, 0.62], [0.42, 0.5, 0.54], [0.64, 0.42, 0.36], [0.55, 0.53, 0.42], [0.68, 0.6, 0.42]];
const BOARDS = [[0.36, 0.45, 0.46], [0.52, 0.5, 0.44], [0.3, 0.38, 0.32], [0.5, 0.3, 0.2], [0.24, 0.2, 0.17], [0.55, 0.47, 0.33]];
const TRIMS = [[0.6, 0.58, 0.53], [0.09, 0.2, 0.15], [0.1, 0.18, 0.27], [0.2, 0.11, 0.06], [0.5, 0.49, 0.46], [0.22, 0.05, 0.035]];
const RAILS = [[0.05, 0.055, 0.055], [0.42, 0.42, 0.4], [0.07, 0.13, 0.12], [0.2, 0.22, 0.23]];
// Walls of a house that can fall need a back, because they come to rest either side up and a missing one is a hole in the picture.
const LOOSE_BACK = 0.7;
const pick = (list, random) => list[Math.floor(random() * list.length)];

export function styleOf(b) {
  const random = randomFrom(b.id * 7919 + 13);
  const timber = b.family === 'timber' || b.family === 'kiosk';
  const wall = pick(timber ? BOARDS : WALLS, random).map((v) => v * (0.86 + random() * 0.2));
  return {
    random, wall, timber, trim: pick(TRIMS, random), rail: pick(RAILS, random), shutter: pick(TRIMS, random),
    kind: timber ? KIND.siding : KIND.plaster,
    wish: 2.8 + random() * 1.1, window: [1.05 + random() * 0.45, 0.8 + random() * 0.2, 2.2 + random() * 0.22],
    shutters: random() < (b.family === 'block' ? 0.35 : 0.65), balconies: b.family === 'block' ? 0.35 + random() * 0.65 : random() * 0.35,
    railing: pick(['bars', 'bars', 'wide', 'solid'], random), base: wall.map((v) => v * (random() < 0.5 ? 0.62 : 0.8)), strip: random(),
    slab: [0.42, 0.41, 0.38], cooler: 0.12 + random() * 0.25,
  };
}

const open = (x, z) => isRoad(x, z) || inside(SQUARE, x, z);
const streetSide = ({ from, t, n, long }) => [0.25, 0.5, 0.75].some((k) => [4.2, 5.4, 6.4].some((out) => open(from[0] + t[0] * long * k + n[0] * out, from[1] + t[1] * long * k + n[1] * out)));

export function addBuilding(kit, b) {
  const { pieces, core } = kit;
  const style = styleOf(b);
  delete b.shops;
  const { random } = style;
  const middle = [(b.x0 + b.x1) / 2, b.ground + b.height / 2, (b.z0 + b.z1) / 2];
  const size = [b.x1 - b.x0, b.height, b.z1 - b.z0];
  const body = pieces.add({ kind: 'frame', at: middle, size, mass: size[0] * size[1] * size[2] * 260, building: b.id });
  const home = { piece: body, middle, color: style.wall, kind: style.kind, shade: 1 };
  core.set(home);
  const strong = !style.timber;
  const hall = b.detailed && strong;
  const faces = sidesOf(b).map((side) => ({ face: createFace(kit, b, side), street: streetSide(side) }));

  const partOf = (face, kind, box, mass) => (b.weak ? { ...home, ...face.piece(kind, box, mass) } : home);

  for (const { face, street } of faces) {
    const bays = baysOf(face.long, style.wish);
    const [first, last] = [bays[0][0], bays.at(-1)[1]];
    for (const [u0, u1] of [[0, first], [last, face.long]]) {
      face.flat(core.set(partOf(face, 'post', [u0, u1, 0, b.height, -0.1, 0], 70)), u0, u1, -0.6, b.height, 0);
      if (b.weak) face.flat(core.set({ shade: LOOSE_BACK }), u0, u1, -0.6, b.height, -0.1, -1);
    }
    face.flat(core.set({ ...home, color: style.base }), first, last, -0.6, 0.12, 0);
    core.set(home);
    if (hall) for (const [i, [u0]] of [...bays, [last]].entries()) {
      core.set({ color: style.base, kind: KIND.concrete, shade: 0.3 });
      face.box(core, u0 - 0.17, u0 + 0.17, 0.1, FLOOR, -0.42, -0.02, i % 2 ? 'lrb' : 'lrbf');
      core.set(home);
    }
    const pattern = Math.floor(random() * 3);
    for (let level = 0; level < b.floors; level++) {
      const [v0, v1] = [floorAt(level), level === b.floors - 1 ? b.height : floorAt(level + 1)];
      bays.forEach(([u0, u1], i) => {
        const seed = random();
        const middleU = (u0 + u1) / 2;
        if (level === 0) { groundBay(kit, face, { u0, u1, v0, v1, seed, home, style, b, index: i, street }, hall); return; }
        const own = partOf(face, 'wall', [u0, u1, v0, v1, -0.1, 0], (u1 - u0) * 130);
        const spec = { u0, u1, v0, v1, seed, home: own, style, b, index: i, street };
        core.set(own);
        const wide = u1 - u0;
        const isBalcony = street && b.floors > 1 && strong && ((i + pattern) % 3 !== 0 || pattern === 2) && style.balconies > 0.3 + 0.25 * (i % 2);
        const blind = !street && random() < (i % 2 ? 0.6 : 0.2);
        const back = b.weak ? LOOSE_BACK : 0;
        if (blind) { face.panel(core, [u0, u1, v0, v1], null, { back }); return; }
        const half = Math.min(wide / 2 - 0.2, street ? style.window[0] / 2 + (isBalcony ? 0.15 : 0) : 0.38);
        const sill = isBalcony ? 0.03 : street ? style.window[1] : 1.25;
        const hole = [middleU - half, middleU + half, v0 + sill, v0 + style.window[2]];
        face.panel(core, [u0, u1, v0, v1], hole, { back });
        opening(kit, face, hole, spec, { isBalcony, floor: v0, room: [u0 + 0.12, u1 - 0.12] });
        if (isBalcony) face.balcony(middleU - Math.min(wide / 2 - 0.08, half + 0.55), middleU + Math.min(wide / 2 - 0.08, half + 0.55), v0, { style: style.railing, color: style.rail, slab: style.slab, home: own, random });
        if (b.detailed && random() < style.cooler) cooler(kit, face, isBalcony ? middleU + half + 0.05 : middleU + half * 0.2, isBalcony ? v0 + 0.05 : v0 + sill - 0.72, isBalcony ? 0.05 : 0.08, b);
        core.set(home);
      });
      if (level && strong && style.strip < 0.6) {
        core.set({ color: style.slab, kind: KIND.concrete });
        face.box(core, 0, face.long, v0 - 0.2, v0 - 0.02, 0, 0.05, 'tdf');
        core.set(home);
      }
    }
    if (b.detailed && style.timber) {
      core.set({ ...home, color: style.trim, kind: KIND.smooth, shade: 0.95 });
      if (b.floors > 1) face.box(core, 0, face.long, floorAt(1) - 0.12, floorAt(1) + 0.08, 0, 0.05);
      for (const u of [0, face.long - 0.13]) {
        core.set({ ...partOf(face, 'post', [u, u + 0.13, 0, b.height, 0, 0.04], 20), color: style.trim, kind: KIND.smooth });
        face.box(core, u, u + 0.13, 0, b.height, 0, 0.036, 'lrf');
      }
      core.set(home);
    }
    if (b.detailed) pipes(kit, face, b, style, home, (u) => partOf(face, 'post', [u - 0.15, u + 0.15, 0, b.height, 0, 0.1], 12));
  }
  if (hall) rooms(kit, b, style, faces);
  roofOf(kit, b, style, home, faces);
  if (b.foot < b.ground - 0.5) {
    core.set({ ...home, color: [0.3, 0.27, 0.23], kind: KIND.concrete, shade: 0.9 });
    core.box([b.x0 + 0.004, b.foot - 0.4, b.z0 + 0.004], [b.x1 - 0.004, b.ground - 0.55, b.z1 - 0.004], 'xXzZ');
  }
  return body;
}

function opening({ core }, face, hole, { seed, home, style, b }, { isBalcony, floor, room, see = false }) {
  const [a, c, d, e] = hole;
  core.set({ ...home, color: style.trim, kind: KIND.smooth, shade: 0.8 });
  face.frame(core, hole, { bars: b.detailed || isBalcony ? 1 : 0, cross: seed > 0.7 ? 0.72 : 0, back: b.detailed });
  face.pane([a + 0.03, c - 0.03, d + 0.03, e - 0.03], -DEEP + 0.03, { roomAt: [...room, floor], seed, see });
  if (!isBalcony) {
    core.set({ ...home, color: style.slab, kind: KIND.concrete, shade: 0.95 });
    face.box(core, a - 0.07, c + 0.07, d - 0.06, d, -0.12, 0.07);
  }
  if (style.timber && b.detailed) {
    core.set({ ...home, color: style.trim, kind: KIND.smooth, shade: 0.95 });
    for (const [p, q, r, s] of [[a - 0.11, a, d, e], [c, c + 0.11, d, e], [a - 0.15, c + 0.15, e, e + 0.14]]) face.box(core, p, q, r, s, 0, 0.045);
  }
  core.set(home);
  if (style.shutters && b.detailed && !isBalcony) face.shutters(hole, style.shutter, style.random, home);
}

function groundBay(kit, face, spec, hall) {
  const { core } = kit;
  const { u0, u1, v0, v1, home, style, b, street, seed, index } = spec;
  const { random } = style;
  const wide = u1 - u0;
  const middle = (u0 + u1) / 2;
  const back = hall ? INDOORS : b.weak ? LOOSE_BACK : 0;
  const box = [u0 + (hall ? 0.17 : 0), u1 - (hall ? 0.17 : 0), v0, v1];
  if (hall) face.flat(core.set({ ...home, color: style.base }), u0 - 0.001, u0 + 0.17, v0, v1, 0);
  if (hall) face.flat(core, u1 - 0.17, u1 + 0.001, v0, v1, 0);
  const wall = () => {
    core.set({ ...home, ...(b.detailed ? face.piece('infill', [box[0], box[1], v0, v1, -DEEP, 0], wide * (style.timber ? 90 : 700)) : {}), color: style.base });
  };
  if (street && b.detailed && wide > 2.2 && (b.family === 'block' ? random() < 0.75 : b.family !== 'timber' && random() < 0.35)) {
    shopFront(kit, face, { ...spec, box });
    core.set(home);
    return;
  }
  wall();
  const door = street && index === (b.id % 2);
  if (!street && (index % 2 || b.id % 3 === 0)) {
    face.panel(core, box, null, { back });
  } else if (door) {
    const hole = [middle - 0.52, middle + 0.52, v0 - 0.02, v0 + 2.13];
    face.panel(core, box, hole, { back });
    core.set({ color: style.trim, kind: KIND.smooth, shade: 0.8 });
    face.frame(core, hole, { bars: 0, back: b.detailed });
    core.set({ ...face.piece('door', [...hole, -0.16, -0.11], 38), color: style.shutter.map((v) => v * 0.9 + 0.02), kind: KIND.smooth, shade: 0.9 });
    face.box(core, hole[0] + 0.05, hole[1] - 0.05, hole[2], hole[3] - 0.05, -0.16, -0.115, 'fb');
    if (b.detailed) {
      core.set({ shade: 0.7 });
      for (const [p, q] of [[0.18, 0.95], [1.15, 1.9]]) for (const s of [-1, 1]) face.box(core, middle + (s < 0 ? -0.4 : 0.06), middle + (s < 0 ? -0.06 : 0.4), v0 + p, v0 + q, -0.115, -0.1);
      core.set({ kind: KIND.chrome, color: [0.55, 0.5, 0.4], shade: 1 });
      face.box(core, middle + 0.4, middle + 0.43, v0 + 0.98, v0 + 1.12, -0.115, -0.06);
      core.set({ ...home, color: style.slab, kind: KIND.concrete });
      face.box(core, hole[0] - 0.2, hole[1] + 0.2, -0.55, 0.12, -0.05, 0.32);
    }
  } else {
    const half = Math.min(wide / 2 - 0.35, street ? style.window[0] / 2 : 0.45);
    const hole = [middle - half, middle + half, v0 + (street ? 0.95 : 1.3), v0 + 2.2];
    face.panel(core, box, hole, { back });
    opening(kit, face, hole, { ...spec, home: { ...core.pen } }, { isBalcony: false, floor: v0, room: [u0 + 0.12, u1 - 0.12], see: hall });
    if (b.detailed && street && seed < 0.45) {
      core.set({ ...face.piece('railing', [...hole, 0, 0.05], 12), color: style.rail, kind: KIND.metal, shade: 1 });
      for (let u = hole[0] + 0.06; u < hole[1]; u += 0.13) face.box(core, u - 0.008, u + 0.008, hole[2], hole[3], 0.02, 0.036, 'lrf');
      for (const v of [0.12, 0.5, 0.88]) face.box(core, hole[0], hole[1], hole[2] + (hole[3] - hole[2]) * v, hole[2] + (hole[3] - hole[2]) * v + 0.03, 0.012, 0.02, 'tdf');
    }
  }
  core.set(home);
}

function cooler({ core, trim }, face, u, v, w, b) {
  const id = face.piece('cooler', [u, u + 0.8, v, v + 0.56, w, w + 0.3], 34);
  core.set({ ...id, color: [0.56, 0.55, 0.51], kind: KIND.smooth, shade: 1 });
  face.box(core, u, u + 0.8, v, v + 0.56, w, w + 0.3);
  core.set({ color: [0.05, 0.05, 0.05], shade: 0.5 });
  const [cu, cv] = [u + 0.3, v + 0.28];
  const at = (k, r) => face.at(cu + Math.cos((k / 14) * Math.PI * 2) * r, cv + Math.sin((k / 14) * Math.PI * 2) * r, w + 0.303);
  for (let k = 0; k < 14; k += 2) core.quad([at(k, 0.01), at(k, 0.23), at(k + 1, 0.23), at(k + 2, 0.23)], [face.nx, 0, face.nz]);
  trim.set({ ...core.pen, color: [0.5, 0.49, 0.45], shade: 1, kind: KIND.metal });
  for (const r of [0.09, 0.16, 0.23]) trim.tube(Array.from({ length: 14 }, (_, k) => face.at(cu + Math.cos((k / 14) * Math.PI * 2) * r, cv + Math.sin((k / 14) * Math.PI * 2) * r, w + 0.315)), 0.006, 3, { closed: true });
  for (const s of [0.1, 0.7]) face.box(trim, u + s - 0.02, u + s + 0.02, v - 0.04, v, 0, w + 0.3);
  if (b.id % 2) trim.set({ color: [0.45, 0.43, 0.38] }).tube([face.at(u + 0.75, v + 0.1, w + 0.1), face.at(u + 0.9, v - 0.05, 0.05), face.at(u + 0.92, v - 1.3, 0.04)], 0.017, 5);
}

function pipes({ trim }, face, b, style, home, own) {
  const { random } = style;
  const color = random() < 0.5 ? [0.3, 0.29, 0.27] : style.wall.map((v) => v * 0.8);
  const u = random() < 0.5 ? 0.16 : face.long - 0.16;
  trim.set({ ...own(u), color, kind: KIND.metal, shade: 0.95 });
  trim.tube([[u, b.height - 0.5, 0.08], [u, 0.35, 0.08], [u + 0.02, 0.18, 0.2]].map((p) => face.at(...p)), 0.05, 7);
  for (let v = 1.2; v < b.height - 0.6; v += 2.4) face.box(trim, u - 0.08, u + 0.08, v, v + 0.03, 0, 0.13);
  trim.set({ ...home, color: [0.035, 0.035, 0.035], kind: KIND.rubber });
  const v = floorAt(1) - 0.35 - random() * 0.2;
  const line = (h, sag, w) => trim.tube(Array.from({ length: Math.ceil(face.long / 0.8) + 1 }, (_, k) => {
    const s = Math.min(face.long, k * 0.8);
    return face.at(s, h - Math.abs(Math.sin(s * 1.9)) * sag, w);
  }), 0.011, 4);
  line(v, 0.05, 0.02);
  if (random() < 0.7) line(v - 0.09, 0.09, 0.03);
  if (random() < 0.6) trim.tube([face.at(face.long * 0.4, v, 0.02), face.at(face.long * 0.4 + 0.05, b.height - 0.3, 0.02)], 0.01, 4);
}
