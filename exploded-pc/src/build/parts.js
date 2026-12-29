import {
  BOARD, BOARD_SCREWS, CABLE_SLOTS, CABLES, CARD, CASE, DISK, DRIVE, DRIVE_AT, FAN120, FAN140, FANS, FREE_SLOTS, HOSE_CLIP, HOSES, LATCHES, MEMORY, ON_BOARD, PILLAR, PORTS, PUMP, RADIATOR, SOCKET, SOCKET_BARS, SUPPLY, TRAY,
} from './sizes.js';
import { boxesAlong, clipOf, curve, plugAt, stubShare, without } from './runs.js';
import { CABLE_DRAW, PATHS } from '../motion/paths.js';
import { Vector3 } from 'three';

// Boxes are written here where they stand at home and kept in the part's own frame, so that they travel with it.
const list = [];
export const CABLE_STUBS = [];
function part(id, label, home, boxes, more = {}) {
  const own = boxes.map(([a, b, c, d, e, f]) => [a - home[0], b - home[1], c - home[2], d - home[0], e - home[1], f - home[2]]);
  list.push({ id, label, parent: null, home, boxes: own, path: PATHS[id] ?? [], ...more });
}
const group = (id, label, home, parent = null) => part(id, label, home, [], { parent });
const middle = ([a, b, c, d, e, f]) => [(a + d) / 2, (b + e) / 2, (c + f) / 2];
const single = (id, label, box, more) => part(id, label, middle(box), [box], more);
const around = ([x, y, z], [w, h, d]) => [x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2];

const AXIS = { x: 0, y: 1, z: 2 };
export const axisOf = (name) => AXIS[name.at(-1)];

// A ring of four bars and the rotor inside them: one box would claim the air a fan stands in.
function fanBoxes(at, size, normal) {
  const n = axisOf(normal);
  const [u, v] = [0, 1, 2].filter((k) => k !== n);
  const box = (du, dv, dn) => {
    const lo = [0, 0, 0];
    const hi = [0, 0, 0];
    [lo[u], hi[u]] = du;
    [lo[v], hi[v]] = dv;
    [lo[n], hi[n]] = dn;
    return [...lo.map((k, i) => k + at[i]), ...hi.map((k, i) => k + at[i])];
  };
  const h = size / 2;
  const t = 6;
  const deep = [-14, 14];
  return [
    box([-h, h], [-h, -h + t], deep), box([-h, h], [h - t, h], deep),
    box([-h, -h + t], [-h + t, h - t], deep), box([h - t, h], [-h + t, h - t], deep),
    box([-h + t + 2, h - t - 2], [-h + t + 2, h - t - 2], [-10, 10]),
  ];
}

function fan(id, label, at, spec, normal, row, parent) {
  part(id, label, at, fanBoxes(at, spec.size, normal), { parent, fan: { spec, normal, row } });
}

const { x: X, y: Y, z: Z, glass, glassBottom: low, roof, floor } = CASE;

part('case', 'Case frame', [0, 0, 0], [
  [-X + 6, low, -Z + 3, X - 14, floor, Z - glass],
  [-X, low - 10, -Z, X, low, Z],
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => around([sx * 230, -Y + 9, sz * 130], [50, 18, 40]))),
  [-X, low, -Z + 3, -X + 2.5, roof, Z - 7],
  ...without([-X + 2.5, floor, TRAY.to, roof], CABLE_SLOTS).map(([a, b, c, d]) => [a, b, TRAY.z - 1, c, d, TRAY.z]),
  [TRAY.to, 214, -104, 228, 222, -101],
  [TRAY.to, floor, -104, 228, -219, -101],
  [TRAY.to, floor, -101, 228, floor + 3, TRAY.z - 1],
  [-X, low, Z - 7, -X + 6, roof, Z],
  [-X, low, -Z, -X + 6, roof, -Z + 3],
]);
single('top-panel', 'Top panel', [-X, roof, -Z, X, Y, Z]);
single('left-glass', 'Glass side panel', [-X + 6, low, Z - glass, X - glass, roof, Z]);
single('front-glass', 'Glass front panel', [X - glass, low, PILLAR.to, X, roof, Z]);
single('right-panel', 'Right side panel', [-X + 6, low, -Z, X - 14, roof, -Z + 3]);
single('front-pillar', 'Front pillar and light', [X - 14, low, PILLAR.from, X, roof, PILLAR.to]);
single('port-bar', 'Front ports', [X - 26, PORTS.y - 9, PORTS.bar.from, X, PORTS.y + 7, PORTS.bar.to]);

group('cooler', 'Liquid cooler', [...RADIATOR.at], null);
single('radiator', 'Radiator, 420 mm', around(RADIATOR.at, [RADIATOR.length, RADIATOR.thick, RADIATOR.wide]), { parent: 'cooler' });
FANS.top.forEach((at, i) => fan(`top-fan-${i + 1}`, 'Radiator fan', at, FAN140, '-y', 'x', 'cooler'));
FANS.side.forEach((at, i) => fan(`side-fan-${i + 1}`, 'Side intake fan', at, FAN140, '+z', 'y', null));
FANS.bottom.forEach((at, i) => fan(`bottom-fan-${i + 1}`, 'Bottom intake fan', at, FAN140, '+y', 'x', null));

{
  const at = FANS.rear;
  const [x, y, z] = at;
  const h = FAN120.size / 2;
  const ring = (from, to, t) => [
    [from, y - h, z - h, to, y - h + t, z + h], [from, y + h - t, z - h, to, y + h, z + h],
    [from, y - h + t, z - h, to, y + h - t, z - h + t], [from, y - h + t, z + h - t, to, y + h - t, z + h],
  ];
  group('rear-fan', 'Rear exhaust fan', at);
  const layer = { parent: 'rear-fan', fan: { spec: FAN120, normal: '+x', row: 'y' } };
  part('rear-fan-frame', 'Fan frame', at, ring(x - 14, x + 12, 6), layer);
  part('rear-fan-blades', 'Fan blades', at, [[x - 10, y - h + 8, z - h + 8, x + 6, y + h - 8, z + h - 8]], layer);
  part('rear-fan-screen', 'Fan screen', at, [[x + 6.5, y - 21, z - 21, x + 12.5, y + 21, z + 21]], layer);
  part('rear-fan-ring', 'Light ring', at, ring(x + 12.5, x + 14, 6), layer);
}

{
  const [x, y] = PUMP.at;
  const h = PUMP.size / 2;
  group('pump-block', 'Pump block', PUMP.at, 'cooler');
  const layer = (id, label, from, to, half) => single(id, label, [x - half, y - half, from, x + half, y + half, to], { parent: 'pump-block' });
  layer('pump-plate', 'Copper cold plate', -26, -23, 27);
  layer('pump-jet', 'Jet plate', -23, -18, 30);
  layer('pump-impeller', 'Impeller', -18, -6, 25);
  layer('pump-cover', 'Chamber cover', -6, -2, 31);
  // The housing's skirt goes with the coil: it walls the chamber in below the motor.
  const [out, inner] = [h, 31.2];
  part('pump-coil', 'Motor coil and board', [x, y, 6], [
    [x - h, y - h, -2, x + h, y + h, 14],
    [x - out, y - out, -18, x - inner, y + out, -2], [x + inner, y - out, -18, x + out, y + out, -2],
    [x - inner, y - out, -18, x + inner, y - inner, -2], [x - inner, y + inner, -18, x + inner, y + out, -2],
  ], { parent: 'pump-block' });
  layer('pump-screen', 'Screen cap, 2.4 inch', 14, 32, h);
}
const end = PUMP.at[0] + PUMP.size / 2;
const underRadiator = RADIATOR.at[1] - RADIATOR.thick / 2;
export function hoseBoxes(courses, shift = 0) {
  const { at, long } = clipOf(courses);
  const half = [long / 2 + 2, long / 2 + 2, HOSE_CLIP.deep / 2 + 4];
  const clip = [...at.map((v, k) => v - half[k]), ...at.map((v, k) => v + half[k])];
  const trim = ([a, b, c, d, e, f]) => [Math.max(a, end + shift), b, c, d, Math.min(e, underRadiator), f];
  return [clip, ...courses.flatMap((points) => boxesAlong(points, [7.8, 7.8, 7.8], trim))];
}
part('hoses', 'Hoses', [0, 0, 0], hoseBoxes(HOSES), { parent: 'cooler' });

const face = SOCKET[2];
part('motherboard', 'Motherboard', BOARD.at, [
  around(BOARD.at, [BOARD.length, BOARD.height, BOARD.thick]),
  ...[...Object.values(ON_BOARD), ...SOCKET_BARS, ...FREE_SLOTS, ...LATCHES].map(([a, b, c, d, top]) => [a, b, face, c, d, top]),
  ...BOARD_SCREWS.map(([x, y]) => [x - 3.2, y - 3.2, face, x + 3.2, y + 3.2, face + 1.6]),
]);
single('cpu', 'Processor', [SOCKET[0] - 20, SOCKET[1] - 20, SOCKET[2], SOCKET[0] + 20, SOCKET[1] + 20, -26]);
MEMORY.x.forEach((x, i) => single(`memory-${i + 1}`, 'Memory', [x - MEMORY.thick / 2, MEMORY.y - MEMORY.length / 2, SOCKET[2], x + MEMORY.thick / 2, MEMORY.y + MEMORY.length / 2, SOCKET[2] + MEMORY.height]));
single('ssd-1', 'NVMe drive', around(DRIVE_AT[0], [DRIVE.length, DRIVE.width, DRIVE.thick]));
single('m2-cover-1', 'Drive cover', [-170, -6, -32.4, -60, 24, -24]);
single('ssd-2', 'NVMe drive', around(DRIVE_AT[1], [DRIVE.length, DRIVE.width, DRIVE.thick]));
single('m2-cover-2', 'Drive cover', [-185, -113, -32.4, -35, -43, -30.5]);

{
  const { from, to, top, back, front } = CARD;
  const under = top - CARD.thick;
  const layer = (id, label, box) => single(id, label, box, { parent: 'graphics-card' });
  group('graphics-card', 'Graphics card', middle([from, under, back, to, top, front]));
  layer('card-back', 'Back plate', [from, top - 2, back, to, top, front]);
  const board = from + CARD.board;
  part('card-board', 'Card board and chip', middle([from, top - 7.6, back, board, top - 3.4, front]), [
    [from, top - 7.6, back, board, top - 3.4, front],
    // The 16 pin socket, the bracket at the rear and the port shells behind it.
    [-112, top - 11, front - 12, -88, top - 7.6, front],
    [from, under + 14, back, from + 1.5, top - 5, front],
    [from + 1.5, top - 11, -20, from + 15, top - 7.6, 80],
  ], { parent: 'graphics-card' });
  part('card-base', 'Heat pipes and base', middle([from + 2, top - 14, back + 2, to - 2, top - 7.6, front - 2]), [
    [from + 16, top - 14, back + 2, to - 2, top - 7.6, front - 12],
  ], { parent: 'graphics-card' });
  layer('card-fins', 'Fin stack', [from + 6, top - 36, back + 2, to - 4, top - 14, front - 2]);
  const wall = (a, b, high) => [a, under + 2, front - 2, b, high, front];
  part('card-shroud', 'Shroud', middle([from, under, back, to, under + 14, front]), [
    [from, under, back, to, under + 2, front],
    [from, under + 2, back, to, under + 14, back + 2],
    wall(from + 2, -112, top - 7.6), wall(-112, -88, top - 11), wall(-88, board, top - 7.6), wall(board, to, top - 2),
    [from, under + 2, back + 2, from + 2, under + 14, front - 2],
    [to - 2, under + 2, back + 2, to, top - 2, front - 2],
  ], { parent: 'graphics-card' });
  CARD.fans.forEach((x, i) => layer(`card-fan-${i + 1}`, 'Card fan', [x - 49, top - 48, CARD.fanZ - 49, x + 49, top - 37, CARD.fanZ + 49]));
}

part('disk', 'Hard disk, 18 TB', DISK.at, [around(DISK.at, DISK.size)]);
part('power-supply', 'Power supply, 1200 W', SUPPLY.at, [around(SUPPLY.at, SUPPLY.size)]);
{
  const face = SUPPLY.at[0] + SUPPLY.size[0] / 2;
  const bottom = SUPPLY.at[1] - SUPPLY.size[1] / 2;
  const top = SUPPLY.at[1] + SUPPLY.size[1] / 2;
  const front = SUPPLY.at[2] + SUPPLY.size[2] / 2;
  const clear = ([a, b, c, d, e, f]) => [c < front && b < top && e > bottom ? Math.max(a, face) : a, b, c, d, e, f];
  const tail = ({ end, half, halfAtEnd = half }) => [end[0], end[1] - halfAtEnd[1], end[2] - halfAtEnd[2], end[0] + 10, end[1] + halfAtEnd[1], end[2] + halfAtEnd[2]];
  // A ribbon claims both widths while it turns.
  const claim = ({ half, halfAtEnd = half }) => (share) => (share < 0.83 ? half : share > 0.96 ? halfAtEnd : half.map((v, k) => Math.max(v, halfAtEnd[k])));
  part('cables', 'Cables', [0, 0, 0], Object.values(CABLES).flatMap((cable) => [cable.plug, tail(cable), ...boxesAlong(cable.course, claim(cable), clear)]));

  CABLE_STUBS.push(...Object.values(CABLES).flatMap((cable) => {
    const cut = stubShare(cable, CABLE_DRAW.stub);
    const { position, quaternion } = plugAt(cable, cut);
    const [a, b, c, d, e, f] = cable.plug;
    const corners = [a, d].flatMap((x) => [b, e].flatMap((y) => [c, f].map((z) => new Vector3(x, y, z).applyQuaternion(quaternion).add(new Vector3(...position)).toArray())));
    const plug = [...[0, 1, 2].map((k) => Math.min(...corners.map((p) => p[k]))), ...[0, 1, 2].map((k) => Math.max(...corners.map((p) => p[k])))];
    const rest = Array.from({ length: 5 }, (_, i) => curve(cable.course).getPointAt(cut + ((1 - cut) * i) / 4).toArray());
    return [plug, tail(cable), ...boxesAlong(rest, cable.halfAtEnd ?? cable.half, clear)];
  }));
}

export const PARTS = list;
export const partOf = (id) => {
  const found = list.find((p) => p.id === id);
  if (!found) throw new Error(`No part is called "${id}": use one of the ids in src/build/parts.js.`);
  return found;
};

export const worldBoxes = (p, at = p.home) => p.boxes.map(([a, b, c, d, e, f]) => [a + at[0], b + at[1], c + at[2], d + at[0], e + at[1], f + at[2]]);

// Pairs that reach into each other at home in the real machine.
export const TOUCHING = [];
