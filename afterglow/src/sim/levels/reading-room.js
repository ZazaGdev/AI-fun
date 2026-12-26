import { box } from '../level.js';

const WEST = -9;
const EAST = 9;
const NORTH = -8.6;
const SOUTH = 6.6;
const WALL = 0.3;
const ROOF = 5.2;
const DOOR_HALF = 0.9;
const DOOR_HIGH = 2.4;
const DOORS = { west: 4.5, east: -1.6 };

// 0.15 short of the panels' face at -3.4, so that the outer blocks can pass behind them.
const STACKS = { front: -3.55, back: -6.6, high: 2.5 };
const BLOCKS = [[-6, -3, -2.8], [-3, -1, -1.4], [-1, 1, 0], [1, 3, 1.4], [3, 6, 2.8]];
const AISLES = [-5.1, -1.7, 1.7, 5.1];
const AISLE_HALF = 0.7;

const DEPTH = 0.45;
const BAY = 1;
const UPRIGHT = 0.05;
// How much of a bay is empty when only half of it is: no window may be narrower than 0.5 m.
const HALF = 0.55;
const BOARD = 0.03;
const BOOKS = 0.25;

// A bay of a tier is F (full), E (empty), L or R (only the half toward lower or higher x or z is empty).
const SHELVES = [
  { along: 'x', at: 2.4, from: -6.6, chest: 'FEFRE', head: 'EFFEF' },
  { along: 'x', at: 2.4, from: 2, chest: 'EFFEF', head: 'FEFFE' },
  { along: 'x', at: 0.2, from: -9, chest: 'FEFE', head: 'EFFE' },
  { along: 'x', at: 0.2, from: -2.5, chest: 'EFEFE', head: 'EFEFE' },
  { along: 'x', at: 0.2, from: 5, chest: 'EFEF', head: 'EFFE' },
];

function runsOf(bays, from) {
  const runs = [];
  [...bays].forEach((bay, i) => {
    if (bay === 'E') return;
    const start = from + i * BAY + (bay === 'L' ? HALF : 0);
    const end = from + (i + 1) * BAY - (bay === 'R' ? HALF : 0);
    const last = runs.at(-1);
    if (last && start - last[1] < 1e-9) last[1] = end;
    else runs.push([start, end]);
  });
  return runs;
}

function boxesOfShelf({ along, at, from, chest, head }) {
  const piece = (kind, a0, a1, y0, y1) => (along === 'x'
    ? box(kind, a0, a1, at - DEPTH / 2, at + DEPTH / 2, y0, y1)
    : box(kind, at - DEPTH / 2, at + DEPTH / 2, a0, a1, y0, y1));
  const to = from + chest.length * BAY;
  const board = (y) => piece('shelf', from, to, y, y + BOARD);
  return [
    piece('books', from, to, 0, 1.12),
    board(1.12),
    ...runsOf(chest, from).map(([a, b]) => piece('books', a, b, 1.15, 1.15 + BOOKS)),
    board(1.45),
    ...runsOf(head, from).map(([a, b]) => piece('books', a, b, 1.48, 1.48 + BOOKS)),
    piece('books', from, to, 1.8, 1.83 + BOOKS),
    board(2.27),
    ...Array.from({ length: chest.length + 1 }, (_, i) => {
      const left = Math.min(to - UPRIGHT, Math.max(from, from + i * BAY - UPRIGHT / 2));
      return piece('shelf', left, left + UPRIGHT, 1.12, 2.27);
    }),
  ];
}

const rowOf = ({ along, at, from, chest }) => {
  const [a, b, c, d] = [from, from + chest.length * BAY, at - DEPTH / 2, at + DEPTH / 2];
  return along === 'x' ? { min: [a, 0, c], max: [b, 2.3, d] } : { min: [c, 0, a], max: [d, 2.3, b] };
};

function sideWall(side, doorZ) {
  const span = (a, b) => [Math.min(side * a, side * b), Math.max(side * a, side * b)];
  const face = EAST;
  return [
    box('wall', ...span(face, face + WALL), NORTH - WALL, doorZ - DOOR_HALF, 0, ROOF),
    box('wall', ...span(face, face + WALL), doorZ + DOOR_HALF, SOUTH + WALL, 0, ROOF),
    box('wall', ...span(face, face + WALL), doorZ - DOOR_HALF, doorZ + DOOR_HALF, DOOR_HIGH, ROOF),
    box('floor', ...span(face, face + 1.9), doorZ - DOOR_HALF - WALL, doorZ + DOOR_HALF + WALL, -0.3, 0),
    box('passage', ...span(face + WALL, face + 1.6), doorZ - DOOR_HALF - WALL, doorZ - DOOR_HALF, 0, DOOR_HIGH),
    box('passage', ...span(face + WALL, face + 1.6), doorZ + DOOR_HALF, doorZ + DOOR_HALF + WALL, 0, DOOR_HIGH),
    box('passage', ...span(face + 1.6, face + 1.9), doorZ - DOOR_HALF - WALL, doorZ + DOOR_HALF + WALL, 0, DOOR_HIGH),
  ];
}

const boxes = [
  box('floor', WEST, EAST, NORTH, SOUTH, -0.3, 0),
  box('wall', WEST, EAST, SOUTH, SOUTH + WALL, 0, ROOF),
  box('wall', WEST, EAST, NORTH - WALL, NORTH, 0, ROOF),
  ...sideWall(-1, DOORS.west),
  ...sideWall(1, DOORS.east),
  box('glass', WEST, EAST, NORTH, SOUTH, ROOF, ROOF + 0.05),
  ...[-5, -1, 3].map((z) => box('beam', WEST, EAST, z - 0.06, z + 0.06, ROOF - 0.2, ROOF)),
  ...[-4.5, 0, 4.5].map((x) => box('beam', x - 0.06, x + 0.06, NORTH, SOUTH, ROOF - 0.2, ROOF)),
  box('end', WEST, -6, STACKS.front, -3.4, 0, ROOF),
  box('end', 6, EAST, STACKS.front, -3.4, 0, ROOF),
  box('end', -6, 6, STACKS.front, -3.4, STACKS.high, ROOF),
  ...SHELVES.flatMap(boxesOfShelf),
  box('desk', -8.2, -5.4, -1.75, -0.85, 0, 1.1),
  box('table', -4.8, -2.4, 4.1, 5.2, 0, 0.76),
  box('table', 4, 6.4, 4.35, 5.45, 0, 0.76),
  box('cabinet', WEST, -7.4, 5.6, 6.1, 0, 1.3),
  box('trolley', -0.5, 0.5, -1.9, -1.4, 0, 1.1),
  box('globe', 5.7, 6.6, -1.5, -0.6, 0, 1.5),
];

const barriers = Object.entries(DOORS).map(([name, z]) => {
  const x = name === 'west' ? [WEST - WALL, WEST] : [EAST, EAST + WALL];
  return box('barrier', ...x, z - DOOR_HALF, z + DOOR_HALF, 0, ROOF);
});

const between = (minX, maxX, minZ, maxZ) => ({ minX, maxX, minZ, maxZ });

export const READING_ROOM = {
  name: 'Reading room',
  boxes,
  barriers,
  shelves: SHELVES.map((each) => ({ ...each, depth: DEPTH, bay: BAY, half: HALF })),
  shelfRows: SHELVES.map(rowOf),
  floor: { minX: WEST, maxX: EAST, minZ: NORTH, maxZ: SOUTH },
  start: { x: 0.5, z: 5.5, yaw: 0, pitch: 0 },
  hand: { kind: 'book', rounds: 0 },
  places: {
    across: [-0.4, 1.3],
    middleWest: [-3.7, 1.3],
    middleFarWest: [-6, 1.3],
    middleWestEnd: [-8.2, 1.3],
    middleEast: [3.7, 1.3],
    middleFarEast: [6, 1.3],
    middleEastEnd: [8.1, 1.3],
    lane: [0.3, 3.5],
    southWest: [-5.6, 3.4],
    southWestLane: [-2, 3.4],
    southWestEnd: [-7.8, 3.3],
    southEastLane: [2.4, 3.4],
    southEast: [5.2, 3.5],
    southEastEnd: [8.1, 3.4],
    south: [-1.4, 5.7],
    southCorner: [7.6, 5.8],
    gapWest: [-3.75, -0.6],
    gapEast: [3.75, -0.6],
    northMiddle: [-1.7, -1.1],
    northEastMiddle: [1.7, -1.1],
    south1: [AISLES[0], -2.7],
    south2: [AISLES[1], -2.7],
    south3: [AISLES[2], -2.7],
    south4: [AISLES[3], -2.7],
    northWestEnd: [-8, -2.7],
    northEastEnd: [8, -2.7],
    north1: [AISLES[0], -7.4],
    north2: [AISLES[1], -7.4],
    north3: [AISLES[2], -7.4],
    north4: [AISLES[3], -7.4],
    westDoor: [-8.2, 4.5],
    eastDoor: [8.2, -1.6],
  },
  search: 2,
  roam: ['across', 'gapEast'],
  watch: { behind: STACKS.front, places: ['south1', 'south2', 'south3', 'south4'] },
  aisles: [
    between(WEST, -1.6, 0.425, 2.175),
    between(2, EAST, 0.425, 2.175),
    ...AISLES.map((x) => between(x - AISLE_HALF, x + AISLE_HALF, STACKS.back, STACKS.front)),
  ],
  doors: {
    west: { inside: [WEST - 1.2, DOORS.west], place: 'westDoor' },
    east: { inside: [EAST + 1.2, DOORS.east], place: 'eastDoor' },
    ...Object.fromEntries(AISLES.map((x, i) => [`aisle${i + 1}`, { inside: [x, -7.6], place: `north${i + 1}` }])),
  },
  openers: ['across', 'south1'],
  guns: [
    { at: [-5.6, 1.15, -1.1], rounds: 3 },
    { kind: 'book', at: [-2.7, 0.81, 4.4], rounds: 0 },
    { kind: 'book', at: [5.2, 0.81, 4.9], rounds: 0 },
  ],
  arrivals: [{ at: 2, door: 'west' }, { at: 4, door: 'east' }, { at: 6, door: 'west' }],
  turn: {
    kind: 'stacks',
    // The stacks stand in the room before they move, unlike a train.
    there: true,
    at: 8,
    fallen: 4,
    glide: 2.4,
    opens: 0,
    slide: 0.4,
    apart: 0.35,
    // Seconds of world time in which no hidden spot is free before one who waits comes by a door instead.
    patience: 1,
    doors: ['aisle1', 'aisle2', 'aisle3', 'aisle4'],
    later: [[3.4, -7.9], [-3.4, -7.9], [0, -7.9], [7.8, -7.9], [-7.8, -7.9]],
    shut: [box('barrier', WEST, EAST, NORTH, -3.4, 0, ROOF)],
  },

  moving(since) {
    const share = Math.max(0, Math.min(1, since / this.turn.glide));
    const eased = share * share * (3 - 2 * share);
    return BLOCKS.map(([from, to, by]) => box('stack', from + by * eased, to + by * eased, STACKS.back, STACKS.front, 0, STACKS.high));
  },
};
