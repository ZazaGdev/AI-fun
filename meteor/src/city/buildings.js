import { SQUARE, isRoad } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { createWreck } from '../damage/walls.js';
import { KIND } from '../materials/solid.js';
import { DEEP, INDOORS, baysOf, createFace, floorAt, sidesOf } from './facade.js';
import { FLOOR, inside } from './layout.js';
import { shopFront, rooms } from './shops.js';
import { deckOf, roofOf } from './roofs.js';

const WALLS = [[0.62, 0.52, 0.36], [0.6, 0.36, 0.24], [0.66, 0.62, 0.53], [0.52, 0.57, 0.55], [0.63, 0.46, 0.3], [0.7, 0.68, 0.62], [0.42, 0.5, 0.54], [0.64, 0.42, 0.36], [0.55, 0.53, 0.42], [0.68, 0.6, 0.42]];
const BOARDS = [[0.36, 0.45, 0.46], [0.52, 0.5, 0.44], [0.3, 0.38, 0.32], [0.5, 0.3, 0.2], [0.24, 0.2, 0.17], [0.55, 0.47, 0.33]];
const TRIMS = [[0.6, 0.58, 0.53], [0.09, 0.2, 0.15], [0.1, 0.18, 0.27], [0.2, 0.11, 0.06], [0.5, 0.49, 0.46], [0.22, 0.05, 0.035]];
const RAILS = [[0.05, 0.055, 0.055], [0.42, 0.42, 0.4], [0.07, 0.13, 0.12], [0.2, 0.22, 0.23]];
// Just under the eaves and the coping, so that the top of a wall that stays does not flicker through them.
const UNDER = 0.004;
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

// Long things are cut into lengths, so that each can stay or fall with the wall under it. All that fall on one face are one
// part, because there are thousands of them and none is big enough to be followed by eye.
function lengths(work, u0, u1, v0, v1, home, share, draw) {
  if (!work) return draw(u0, u1, home);
  const count = Math.max(1, Math.round((u1 - u0) / 1.5));
  for (let k = 0; k < count; k++) {
    const [a, c] = [u0 + ((u1 - u0) * k) / count, u0 + ((u1 - u0) * (k + 1)) / count];
    draw(a, c, work.stands(a + 0.01, c - 0.01, v1) ? home : share(v0, v1));
  }
}

function upright(work, u0, u1, v0, v1, home, kind, draw) {
  const stays = work ? Math.min(v1, Math.max(v0, work.standing(u0, u1))) : v1;
  if (stays > v0 + 0.05) draw(v0, stays, home);
  if (v1 - stays > 0.05) draw(stays, v1, work.unless(kind, [u0, u1, stays, v1], (v1 - stays) * 14, true));
}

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
  const ring = b.fate?.ring;
  const wreck = b.detailed && (ring === 'heap' || ring === 'torn') ? createWreck(kit, b, style, b.fate) : null;
  const deck = deckOf(b, style);
  const top = b.height - UNDER;
  const faces = sidesOf(b).map((side) => ({ face: createFace(kit, b, side), street: streetSide(side) }));

  for (const [which, { face, street }] of faces.entries()) {
    const work = wreck?.face(face, which);
    const bays = baysOf(face.long, style.wish);
    const [first, last] = [bays[0][0], bays.at(-1)[1]];
    const ground = b.floors === 1 ? top : floorAt(1);
    for (const [u0, u1] of [[0, first], [last, face.long]]) {
      if (work) work.add({ rect: [u0, u1, -0.6, ground], owner: home });
      else face.flat(core.set(home), u0, u1, -0.6, b.height, 0);
    }
    face.flat(core.set({ ...home, color: style.base }), first, last, -0.6, 0.12, 0);
    core.set(home);
    // One part for all the tops that break off a face, because they are inside the wall and hardly seen.
    let tops = null;
    let fittings = null;
    const fitting = (v0, v1) => (fittings ??= work.unless('fittings', [0, face.long, v0, v1], 120, true));
    const columns = () => {
      for (const [i, [u0]] of [...bays, [last]].entries()) {
        const stays = work ? Math.min(FLOOR, Math.max(0.1, work.standing(u0 - 0.17, u0 + 0.17))) : FLOOR;
        const draw = (low, high, pen) => {
          core.set({ ...pen, color: style.base, kind: KIND.concrete, shade: 0.3 });
          face.box(core, u0 - 0.17, u0 + 0.17, low, high, -0.42, -0.02, `${i % 2 ? 'lrb' : 'lrbf'}${work ? 't' : ''}`);
        };
        if (stays > 0.15) draw(0.1, stays, home);
        if (FLOOR - stays > 0.05) {
          tops ??= work.unless('column', [0, face.long, 0.1, FLOOR], 900, true);
          draw(stays, FLOOR, tops);
        }
        core.set(home);
      }
    };
    if (hall && !work) columns();
    const pattern = Math.floor(random() * 3);
    for (let level = 0; level < b.floors; level++) {
      const [v0, v1] = [floorAt(level), level === b.floors - 1 ? b.height : floorAt(level + 1)];
      let storey = null;
      if (work && level) {
        const roofed = level === b.floors - 1;
        const under = roofed ? deck ?? top : v1;
        storey = work.add({ rect: [0, face.long, v0, under], owner: home });
        // Painted on the inside too, because the roof view looks into it over the edge.
        if (roofed && deck !== null) work.add({ rect: [0, face.long, under, top], owner: home, back: { color: style.wall, kind: style.kind, shade: 0.8 } });
      }
      bays.forEach(([u0, u1], i) => {
        const seed = random();
        const middleU = (u0 + u1) / 2;
        if (level === 0) { groundBay(kit, face, { u0, u1, v0, v1: work && b.floors === 1 ? top : v1, seed, home, style, b, index: i, street, work }, hall); return; }
        const spec = { u0, u1, v0, v1, seed, home, style, b, index: i, work };
        core.set(home);
        const wide = u1 - u0;
        const isBalcony = street && b.floors > 1 && strong && ((i + pattern) % 3 !== 0 || pattern === 2) && style.balconies > 0.3 + 0.25 * (i % 2);
        const blind = !street && random() < (i % 2 ? 0.6 : 0.2);
        if (blind) {
          if (!work) face.panel(core, [u0, u1, v0, v1], null);
          return;
        }
        const half = Math.min(wide / 2 - 0.2, street ? style.window[0] / 2 + (isBalcony ? 0.15 : 0) : 0.38);
        const sill = isBalcony ? 0.03 : street ? style.window[1] : 1.25;
        const hole = [middleU - half, middleU + half, v0 + sill, v0 + style.window[2]];
        if (work) work.hole(storey, hole);
        else face.panel(core, [u0, u1, v0, v1], hole);
        opening(kit, face, hole, spec, { isBalcony, floor: v0, room: [u0 + 0.12, u1 - 0.12] });
        if (isBalcony) {
          const reach = Math.min(wide / 2 - 0.08, half + 0.55);
          const [p, q] = [middleU - reach, middleU + reach];
          const box = [p, q, v0 - 0.16, v0 + 1.1];
          const balcony = (held) => face.balcony(p, q, v0, { style: style.railing, color: style.rail, slab: style.slab, home: held, random });
          if (work) work.tie(box, () => balcony({ ...home, ...work.unless('balcony', box, (q - p) * 420) }));
          else balcony(home);
        }
        if (b.detailed && random() < style.cooler) {
          const u = isBalcony ? middleU + half + 0.05 : middleU + half * 0.2;
          const v = isBalcony ? v0 + 0.05 : v0 + sill - 0.72;
          const fix = () => cooler(kit, face, u, v, isBalcony ? 0.05 : 0.08, b);
          if (work) work.tie([u, u + 0.95, v - (b.id % 2 ? 1.35 : 0.05), v + 0.56], fix);
          else fix();
        }
        core.set(home);
      });
      if (level && strong && style.strip < 0.6) {
        lengths(work, 0, face.long, v0 - 0.2, v0 - 0.02, home, fitting, (p, q, pen) => {
          core.set({ ...pen, color: style.slab, kind: KIND.concrete });
          face.box(core, p, q, v0 - 0.2, v0 - 0.02, 0, 0.05, work ? 'tdflr' : 'tdf');
        });
        core.set(home);
      }
    }
    if (b.detailed && style.timber) {
      core.set({ ...home, color: style.trim, kind: KIND.smooth, shade: 0.95 });
      if (b.floors > 1) lengths(work, 0, face.long, floorAt(1) - 0.12, floorAt(1) + 0.08, home, fitting, (p, q, pen) => {
        core.set({ piece: pen.piece, middle: pen.middle });
        face.box(core, p, q, floorAt(1) - 0.12, floorAt(1) + 0.08, 0, 0.05, work ? 'lrtdf' : undefined);
      });
      for (const u of [0, face.long - 0.13]) {
        upright(work, u, u + 0.13, 0, b.height, home, 'trim', (low, high, pen) => {
          core.set({ ...pen, color: style.trim, kind: KIND.smooth });
          face.box(core, u, u + 0.13, low, high, 0, 0.036, work ? 'lrtf' : 'lrf');
        });
      }
      core.set(home);
    }
    if (b.detailed) pipes(kit, face, b, style, home, work);
    if (hall && work) columns();
    work?.write();
  }
  if (hall) {
    const lid = wreck?.lid([b.x0 + DEEP, b.ground + FLOOR - 0.1, b.z0 + DEEP, b.x1 - DEEP, b.ground + FLOOR, b.z1 - DEEP], size[0] * size[2] * 450);
    const from = pieces.list.length;
    rooms(kit, b, style, lid);
    // Under a heap nothing is left standing; the first of these is the floor itself.
    if (ring === 'heap') for (let id = from + 1; id < pieces.list.length; id++) if (pieces.list[id].kind === 'furniture') wreck.mark(id);
  }
  if (wreck) {
    const lid = wreck.lid([b.x0, b.ground + (deck ?? b.height), b.z0, b.x1, b.ground + b.height + (deck === null ? 2 : 0.1), b.z1], size[0] * size[2] * 300);
    wreck.doomed(() => roofOf(kit, b, style, { ...home, ...lid }, faces, { parapet: false }));
    core.set(home);
  } else roofOf(kit, b, style, home, faces);
  if (b.foot < b.ground - 0.5) {
    core.set({ ...home, color: [0.3, 0.27, 0.23], kind: KIND.concrete, shade: 0.9 });
    core.box([b.x0 + 0.004, b.foot - 0.4, b.z0 + 0.004], [b.x1 - 0.004, b.ground - 0.55, b.z1 - 0.004], 'xXzZ');
  }
  return body;
}

function opening({ core }, face, hole, { seed, home, style, b, work }, { isBalcony, floor, room, see = false }) {
  const [a, c, d, e] = hole;
  const paneOf = () => face.pane([a + 0.03, c - 0.03, d + 0.03, e - 0.03], -DEEP + 0.03, { roomAt: [...room, floor], seed, see });
  // The pane is torn out wherever the house is hit, so whatever falls of the window goes down as one with it.
  const pane = work ? work.tie(hole, () => ({ id: paneOf() }), true).id : paneOf();
  const held = (box) => (!work || work.stands(box[0] + 0.01, box[1] - 0.01, box[3]) ? home : { ...home, piece: pane, middle: work.place(pane) });
  core.set({ ...held([a - 0.05, c + 0.05, d, e]), color: style.trim, kind: KIND.smooth, shade: 0.8 });
  face.frame(core, hole, { bars: b.detailed || isBalcony ? 1 : 0, cross: seed > 0.7 ? 0.72 : 0, back: b.detailed });
  if (!isBalcony) {
    core.set({ ...held([a - 0.07, c + 0.07, d - 0.06, d]), color: style.slab, kind: KIND.concrete, shade: 0.95 });
    face.box(core, a - 0.07, c + 0.07, d - 0.06, d, -0.12, 0.07);
  }
  if (style.timber && b.detailed) {
    core.set({ ...held([a - 0.15, c + 0.15, d, e + 0.14]), color: style.trim, kind: KIND.smooth, shade: 0.95 });
    for (const [p, q, r, s] of [[a - 0.11, a, d, e], [c, c + 0.11, d, e], [a - 0.15, c + 0.15, e, e + 0.14]]) face.box(core, p, q, r, s, 0, 0.045);
  }
  core.set(home);
  if (style.shutters && b.detailed && !isBalcony) {
    const hang = () => face.shutters(hole, style.shutter, style.random, home);
    if (work) work.tie(hole, hang, true);
    else hang();
  }
}

function groundBay(kit, face, spec, hall) {
  const { core } = kit;
  const { u0, u1, v0, v1, home, style, b, street, seed, index, work } = spec;
  const { random } = style;
  const wide = u1 - u0;
  const middle = (u0 + u1) / 2;
  const back = hall ? INDOORS : 0;
  const box = [u0 + (hall ? 0.17 : 0), u1 - (hall ? 0.17 : 0), v0, v1];
  const indoors = hall ? { color: style.base, kind: style.kind, shade: INDOORS } : null;
  if (hall) for (const [p, q] of [[u0, u0 + 0.17], [u1 - 0.17, u1]]) {
    if (work) work.add({ rect: [p, q, v0, v1], owner: home, color: style.base, back: indoors });
    else face.flat(core.set({ ...home, color: style.base }), p === u0 ? p - 0.001 : p, q === u1 ? q + 0.001 : q, v0, v1, 0);
  }
  let owner = home;
  const wall = () => {
    owner = { ...home, ...(b.detailed ? face.piece('infill', [box[0], box[1], v0, v1, -DEEP, 0], wide * (style.timber ? 90 : 700)) : {}), color: style.base };
    core.set(owner);
  };
  const panel = (hole) => {
    if (!work) return face.panel(core, box, hole, { back });
    const region = work.add({ rect: box, owner, color: style.base, back: indoors });
    if (hole) work.hole(region, hole);
  };
  if (street && b.detailed && wide > 2.2 && (b.family === 'block' ? random() < 0.75 : b.family !== 'timber' && random() < 0.35)) {
    shopFront(kit, face, { ...spec, box, indoors });
    core.set(home);
    return;
  }
  wall();
  const door = street && index === (b.id % 2);
  if (!street && (index % 2 || b.id % 3 === 0)) {
    panel(null);
  } else if (door) {
    const hole = [middle - 0.52, middle + 0.52, v0 - 0.02, v0 + 2.13];
    panel(hole);
    core.set({ ...(work?.unless('door frame', hole, 15, true)), color: style.trim, kind: KIND.smooth, shade: 0.8 });
    face.frame(core, hole, { bars: 0, back: b.detailed });
    const leaf = () => face.piece('door', [...hole, -0.16, -0.11], 38);
    core.set({ ...(work ? work.tie(hole, leaf, true) : leaf()), color: style.shutter.map((v) => v * 0.9 + 0.02), kind: KIND.smooth, shade: 0.9 });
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
    panel(hole);
    core.set(owner);
    opening(kit, face, hole, { ...spec, home: { ...core.pen } }, { isBalcony: false, floor: v0, room: [u0 + 0.12, u1 - 0.12], see: hall });
    if (b.detailed && street && seed < 0.45) {
      const bars = () => face.piece('railing', [...hole, 0, 0.05], 12);
      core.set({ ...(work ? work.tie(hole, bars, true) : bars()), color: style.rail, kind: KIND.metal, shade: 1 });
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

function pipes({ trim }, face, b, style, home, work) {
  const { random } = style;
  const held = (kind, box, mass) => work?.unless(kind, box, mass) ?? { piece: home.piece, middle: home.middle };
  const color = random() < 0.5 ? [0.3, 0.29, 0.27] : style.wall.map((v) => v * 0.8);
  const u = random() < 0.5 ? 0.16 : face.long - 0.16;
  const pipe = held('pipe', [u - 0.15, u + 0.15, 0, b.height - 0.5], 12);
  trim.set({ ...pipe, color, kind: KIND.metal, shade: 0.95 });
  trim.tube([[u, b.height - 0.5, 0.08], [u, 0.35, 0.08], [u + 0.02, 0.18, 0.2]].map((p) => face.at(...p)), 0.05, 7);
  for (let v = 1.2; v < b.height - 0.6; v += 2.4) face.box(trim, u - 0.08, u + 0.08, v, v + 0.03, 0, 0.13);
  const v = floorAt(1) - 0.35 - random() * 0.2;
  // The cables that fall go down as one with the pipe, if that falls too.
  const cables = work && !work.stands(0.01, face.long - 0.01, v) && pipe.piece !== home.piece ? pipe : held('cable', [0, face.long, v - 0.1, v], 4);
  trim.set({ ...cables, color: [0.035, 0.035, 0.035], kind: KIND.rubber, shade: 1 });
  const line = (h, sag, w) => trim.tube(Array.from({ length: Math.ceil(face.long / 0.8) + 1 }, (_, k) => {
    const s = Math.min(face.long, k * 0.8);
    return face.at(s, h - Math.abs(Math.sin(s * 1.9)) * sag, w);
  }), 0.011, 4);
  line(v, 0.05, 0.02);
  if (random() < 0.7) line(v - 0.09, 0.09, 0.03);
  if (random() < 0.6) {
    const at = face.long * 0.4;
    const rises = [at - 0.1, at + 0.1, v, b.height - 0.3];
    trim.set(work && !work.stands(at - 0.09, at + 0.09, b.height - 0.3) && cables.piece !== home.piece ? cables : held('cable', rises, 2));
    trim.tube([face.at(at, v, 0.02), face.at(at + 0.05, b.height - 0.3, 0.02)], 0.01, 4);
  }
}
