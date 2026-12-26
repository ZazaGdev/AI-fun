import { box } from '../level.js';

// Metres: x along the platform, z across it, the track to the north (-z).
const HALF = 13;
const ROOF = 4.2;
const DOOR_XS = [-7.5, -2.5, 2.5, 7.5];
const DOOR_HALF = 0.7;
const DOOR_HIGH = 2.2;
const CARS = [{ from: -12.5, to: -4.2, doors: [-7.5] }, { from: -4, to: 4, doors: [-2.5, 2.5] }, { from: 4.2, to: 12.5, doors: [7.5] }];
const TRAIN = { near: -4.25, far: -7, high: 2.9 };

function endOfPlatform(side) {
  const span = (a, b) => [Math.min(side * a, side * b), Math.max(side * a, side * b)];
  return [
    box('floor', ...span(HALF, 14.9), -1.2, 1.2, -1.6, 0),
    box('end', ...span(HALF, 13.3), -4, -0.9, 0, ROOF),
    box('end', ...span(HALF, 13.3), 0.9, 4.25, 0, ROOF),
    box('end', ...span(HALF, 13.3), -0.9, 0.9, 2.4, ROOF),
    box('stair', ...span(13.3, 14.6), -1.2, -0.9, 0, 2.4),
    box('stair', ...span(13.3, 14.6), 0.9, 1.2, 0, 2.4),
    box('stair', ...span(14.6, 14.9), -1.2, 1.2, 0, 2.4),
  ];
}

const column = (x, z) => box('column', x - 0.225, x + 0.225, z - 0.225, z + 0.225, 0, ROOF);
const machine = (x, z) => box('machine', x - 0.4, x + 0.4, z - 0.3, z + 0.3, 0, 1.9);

function bench(x, z, turned) {
  const piece = (kind, across0, across1, high) => (turned
    ? box(kind, x + across0, x + across1, z - 1.2, z + 1.2, 0, high)
    : box(kind, x - 1.2, x + 1.2, z + across0, z + across1, 0, high));
  return [piece('board', -0.05, 0.05, 1.35), piece('seat', -0.45, -0.05, 0.45), piece('seat', 0.05, 0.45, 0.45)];
}

const boxes = [
  box('floor', -HALF, HALF, -4, 4.25, -1.6, 0),
  box('trackbed', -60, 60, -7.7, -4, -1.6, -1.1),
  box('lowwall', -60, 60, -7.7, -7.4, -1.1, 0.3),
  box('parapet', -HALF, HALF, 4, 4.25, 0, 1),
  box('glass', -HALF, HALF, 4.08, 4.14, 1, 3.2),
  ...endOfPlatform(-1),
  ...endOfPlatform(1),
  ...[-2.2, 2.2].map((z) => box('beam', -HALF, HALF, z - 0.125, z + 0.125, ROOF, ROOF + 0.25)),
  ...[-9, -3, 3, 9].map((x) => box('beam', x - 0.12, x + 0.12, -4, 4, ROOF, ROOF + 0.2)),
  ...[[-4, -2.2], [-0.8, 0.8], [2.2, 4]].map(([a, b]) => box('roof', -HALF, HALF, a, b, ROOF + 0.25, ROOF + 0.35)),
  ...[-9, -3, 3, 9].flatMap((x) => [column(x, -2.2), column(x, 2.2)]),
  box('kiosk', -7, -4, -0.7, 1.1, 0, 2.5),
  box('counter', -6.8, -4.2, 1.1, 1.35, 0.95, 1.05),
  box('lift', 4.8, 6.8, -0.6, 1.4, 0, ROOF),
  ...bench(0, -1.4, false),
  ...bench(1.2, 1.8, true),
  machine(-12.4, -2.4),
  machine(7.6, 3.7),
  box('trolley', -11.1, -9.7, -1.8, -1, 0, 1.1),
];

const barriers = [
  box('barrier', -HALF, HALF, -4, -3.7, 0, ROOF),
  box('barrier', -13.3, -HALF, -0.9, 0.9, 0, ROOF),
  box('barrier', HALF, 13.3, -0.9, 0.9, 0, ROOF),
];

function trainAtRest() {
  const still = [];
  const doors = [];
  const { near, far, high } = TRAIN;
  const front = (x0, x1, y0, y1) => box('train', x0, x1, near - 0.1, near, y0, y1);
  for (const car of CARS) {
    let from = car.from;
    for (const x of car.doors) {
      still.push(front(from, x - DOOR_HALF, 0, high), front(x - DOOR_HALF, x + DOOR_HALF, DOOR_HIGH, high));
      from = x + DOOR_HALF;
      for (const side of [-1, 1]) {
        const leaf = box('door', x + Math.min(0, side * DOOR_HALF), x + Math.max(0, side * DOOR_HALF), near - 0.08, near - 0.02, 0, DOOR_HIGH);
        doors.push({ side, box: leaf });
      }
    }
    still.push(
      front(from, car.to, 0, high),
      box('train', car.from, car.to, far, far + 0.1, 0, high),
      box('train', car.from, car.from + 0.1, far, near, 0, high),
      box('train', car.to - 0.1, car.to, far, near, 0, high),
      box('train', car.from, car.to, far, near, high - 0.1, high),
      box('train', car.from, car.to, far, near, -1.1, 0),
    );
  }
  return { still, doors };
}

const AT_REST = trainAtRest();
const shifted = ({ kind, min, max }, by) => ({ kind, min: [min[0] + by, min[1], min[2]], max: [max[0] + by, max[1], max[2]] });

export const FIRST_TRAIN = {
  name: 'First train',
  boxes,
  barriers,
  floor: { minX: -HALF, maxX: HALF, minZ: -3.7, maxZ: 4 },
  start: { x: -0.6, z: 3.2, yaw: 0, pitch: 0 },
  places: {
    north: [-0.6, -3],
    door1: [-7.5, -3],
    door2: [-2.5, -3],
    door3: [2.5, -3],
    door4: [7.5, -3],
    westStair: [-11.6, 0.2],
    eastStair: [11.6, 0],
    southwest: [-10.4, 3.2],
    kioskSouth: [-4.6, 3.5],
    kioskNorth: [-4.6, -1.9],
    middle: [-1.9, 0.4],
    south: [3.6, 3.5],
    liftNorth: [4.6, -1.5],
    east: [8.4, -0.4],
    southeast: [10.4, 2.4],
    behindLift: [10.6, -2.4],
  },
  doors: {
    west: { inside: [-14, 0], place: 'westStair' },
    east: { inside: [14, 0], place: 'eastStair' },
    ...Object.fromEntries(DOOR_XS.map((x, i) => [`train${i + 1}`, { inside: [x, -6.3], place: `door${i + 1}` }])),
  },
  openers: ['north', 'behindLift'],
  guns: [
    { at: [-5, 1.09, 1.22], rounds: 4 },
    { at: [0.6, 0.49, -1.15], rounds: 4 },
  ],
  arrivals: [{ at: 1.8, door: 'west' }, { at: 3.6, door: 'east' }],
  turn: { kind: 'train', at: 7, fallen: 3, glide: 2.6, opens: 0.4, slide: 0.6, apart: 0.35, comesFrom: 34, doors: ['train1', 'train2', 'train3', 'train4'] },

  moving(since, opened = null) {
    const { glide, opens, slide, comesFrom } = this.turn;
    const left = Math.max(0, 1 - since / glide);
    const along = -comesFrom * left * left;
    const openOf = (from) => (from === null ? 0 : Math.max(0, Math.min(1, (since - from) / slide)));
    return [
      ...AT_REST.still.map((each) => shifted(each, along)),
      ...AT_REST.doors.map((door, i) => shifted(door.box, along + door.side * openOf(opened ? opened[Math.floor(i / 2)] : glide + opens) * DOOR_HALF)),
    ];
  },
};
