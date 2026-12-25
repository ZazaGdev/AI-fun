import { segmentBox } from './geometry.js';

export const ROOM = { halfX: 8, halfZ: 6, height: 4 };
const DOOR = { height: 2.4, depth: 1.4 };
const WALL = 0.5;

const box = (kind, x0, x1, z0, z1, y0 = 0, y1 = ROOM.height) => ({ kind, min: [x0, y0, z0], max: [x1, y1, z1] });
const square = (x, z) => box('pillar', x - 0.45, x + 0.45, z - 0.45, z + 0.45);

export const DOORWAYS = [
  { name: 'north', from: -4.5, to: -3.1, inside: [-3.8, -6.8], place: 'northwest' },
  { name: 'east', from: 3.0, to: 4.4, inside: [8.7, 3.7], place: 'eastdoor' },
];

const [NORTH, EAST] = DOORWAYS;
const back = { z: -ROOM.halfZ - DOOR.depth, x: ROOM.halfX + DOOR.depth };

export const BOXES = [
  box('floor', -10.5, 10.5, -8.5, 8.5, -WALL, 0),
  box('ceiling', -10.5, 10.5, -8.5, 8.5, ROOM.height, ROOM.height + WALL),
  box('wall', -8.5, NORTH.from, -6 - WALL, -6),
  box('wall', NORTH.to, 8.5, -6 - WALL, -6),
  box('wall', NORTH.from, NORTH.to, -6 - WALL, -6, DOOR.height),
  box('wall', NORTH.from - WALL, NORTH.from, back.z, -6 - WALL),
  box('wall', NORTH.to, NORTH.to + WALL, back.z, -6 - WALL),
  box('wall', NORTH.from - WALL, NORTH.to + WALL, back.z - WALL, back.z),
  box('wall', NORTH.from, NORTH.to, back.z, -6 - WALL, DOOR.height),
  box('wall', 8, 8 + WALL, -6, EAST.from),
  box('wall', 8, 8 + WALL, EAST.to, 6),
  box('wall', 8, 8 + WALL, EAST.from, EAST.to, DOOR.height),
  box('wall', 8 + WALL, back.x, EAST.from - WALL, EAST.from),
  box('wall', 8 + WALL, back.x, EAST.to, EAST.to + WALL),
  box('wall', back.x, back.x + WALL, EAST.from - WALL, EAST.to + WALL),
  box('wall', 8 + WALL, back.x, EAST.from, EAST.to, DOOR.height),
  box('wall', -8 - WALL, -8, -6, 6),
  box('wall', -8.5, 8.5, 6, 6 + WALL),
  square(-4.2, -1.8),
  square(3.6, -2.6),
  square(-2.4, 2.4),
  square(4.6, 1.2),
  box('slab', -3.1, -0.1, -2.4, -2.0),
  box('slab', 2.2, 2.6, 0.9, 3.9),
];

export const BARRIERS = [
  box('barrier', NORTH.from, NORTH.to, -6 - WALL, -6),
  box('barrier', 8, 8 + WALL, EAST.from, EAST.to),
];

export const PLAYER_START = { x: 0.4, z: 4.8, yaw: 0, pitch: 0 };

export const PLACES = {
  north: [1.2, -4.2],
  northeast: [5.8, -4.3],
  northwest: [-3.8, -4.4],
  west: [-6.2, -0.4],
  southwest: [-5.6, 3.9],
  south: [-0.4, 1.0],
  middle: [1.0, -1.2],
  east: [6.4, -0.8],
  eastdoor: [6.4, 3.7],
  inner: [-2.6, -0.4],
};

function freeWay(a, b, clearance) {
  return BOXES.every((each) => {
    if (each.kind === 'floor' || each.kind === 'ceiling' || each.min[1] >= 2) return true;
    const wide = { min: [each.min[0] - clearance, -1, each.min[2] - clearance], max: [each.max[0] + clearance, 5, each.max[2] + clearance] };
    return segmentBox([a[0], 1, a[1]], [b[0], 1, b[1]], wide) === null;
  });
}

export const LINKS = Object.fromEntries(Object.entries(PLACES).map(([name, at]) => [
  name,
  Object.keys(PLACES).filter((other) => other !== name && freeWay(at, PLACES[other], 0.32)),
]));
