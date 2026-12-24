import { describe, expect, it } from 'vitest';
import { createLayout, inside } from '../src/city/layout.js';
import { writeBuildings } from '../src/city/city.js';
import { BROKEN, GONE, MOST_PIECES, createPieces } from '../src/city/pieces.js';
import { PROPS } from '../src/city/props.js';
import { propPlaces } from '../src/city/street.js';
import { BODIES } from '../src/cars/body.js';
import { parkedCars } from '../src/cars/cars.js';
import { createClock } from '../src/event/clock.js';
import { LEAD_IN, SEA_KEYS, STEP, incoming, phaseAt } from '../src/event/script.js';
import { CITY_END, CROSS_STREETS, GRID, KERB, SEA_DEPTH, SHORE_ROAD, WALL_TOP, WALL_X, groundHeight, isRoad } from '../src/ground/height.js';
import { createLine } from '../src/water/line.js';

const mean = (x) => {
  let sum = 0;
  for (let z = -290; z < 300; z += 20) sum += groundHeight(x, z) / 30;
  return sum;
};

describe('ground', () => {
  it('goes from the deep edge over the beach to the hill', () => {
    expect(mean(GRID.x0 + 1)).toBeLessThan(-SEA_DEPTH);
    expect(Math.abs(mean(0))).toBeLessThan(0.3);
    expect(mean(WALL_X - 1)).toBeLessThan(WALL_TOP - 0.8);
    expect(groundHeight(WALL_X + 1, 30)).toBeCloseTo(WALL_TOP, 1);
    expect(groundHeight(CITY_END + 95, 5)).toBeGreaterThan(15);
  });

  it('has kerbs and is the same on every call', () => {
    expect(groundHeight(SHORE_ROAD.to + 0.1, 9) - groundHeight(SHORE_ROAD.to - 0.1, 9)).toBeCloseTo(KERB, 1);
    for (let k = 0; k < 200; k++) {
      const [x, z] = [GRID.x0 + k * 4.3, -290 + k * 2.9];
      expect(Number.isFinite(groundHeight(x, z))).toBe(true);
      expect(groundHeight(x, z)).toBe(groundHeight(x, z));
    }
  });
});

describe('layout', () => {
  const buildings = createLayout();

  it('has 24 to 34 detailed buildings of all families at the front', () => {
    const front = buildings.filter((b) => b.detailed);
    expect(front.length).toBeGreaterThanOrEqual(24);
    expect(front.length).toBeLessThanOrEqual(34);
    expect(new Set(front.map((b) => b.family))).toEqual(new Set(['block', 'house', 'timber', 'kiosk']));
  });

  it('has no overlapping buildings, and walls on the edges of cells', () => {
    for (let a = 0; a < buildings.length; a++) {
      const p = buildings[a];
      for (const v of [p.x0, p.x1, p.z0, p.z1]) expect(v * 2).toBe(Math.round(v * 2));
      for (let b = a + 1; b < buildings.length; b++) {
        const q = buildings[b];
        expect(p.x0 < q.x1 && q.x0 < p.x1 && p.z0 < q.z1 && q.z0 < p.z1, `buildings ${a} and ${b} overlap`).toBe(false);
      }
    }
  });

  it('keeps every road free with a footpath at each side', () => {
    for (let x = WALL_X + 2; x < CITY_END; x += 1.7) {
      for (let z = -298; z < 299; z += 1.3) {
        if (![[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([a, b]) => isRoad(x + a, z + b))) continue;
        expect(buildings.some((b) => inside(b, x, z)), `a building stands on the road at ${x}, ${z}`).toBe(false);
      }
    }
    for (const { from, to } of [SHORE_ROAD, ...CROSS_STREETS]) expect(to - from).toBeGreaterThanOrEqual(7);
  });
});

describe('city pieces', () => {
  const buildings = createLayout();
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const list = (n) => Array.from({ length: n }, (_, i) => i);
  const signs = { names: list(24), plates: list(24), posters: list(8), signs: {}, cells: [], corners: () => corners };

  it('gives every detailed building its breakable parts, each with its own id', () => {
    const pieces = createPieces();
    const { work } = writeBuildings(pieces, buildings, signs);
    for (const one of work) one();
    expect(pieces.list.length).toBeLessThan(MOST_PIECES * 0.9);
    pieces.list.forEach((p, i) => {
      expect(p.id).toBe(i);
      expect([...p.at, ...p.size, p.mass].every(Number.isFinite), `piece ${i} (${p.kind}) has a number that is none`).toBe(true);
    });
    for (const b of buildings.filter((one) => one.detailed)) {
      const kinds = new Set(pieces.of(b.id).map((p) => p.kind));
      // A flat roof belongs to the frame, because buildings with one keep standing.
      const weak = ['timber', 'kiosk'].includes(b.family);
      for (const kind of ['frame', 'glass', ...(weak ? ['roof'] : []), ...(b.family === 'kiosk' ? [] : ['infill'])]) expect(kinds.has(kind), `building ${b.id} (${b.family}) has no ${kind}`).toBe(true);
    }
  });

  const cornersOf = (writer) => {
    if (!writer.corners) return [];
    const geometry = writer.geometry();
    const [at, piece] = ['position', 'piece'].map((name) => geometry.getAttribute(name).array);
    return Array.from(piece, (id, k) => ({ id, at: [at[k * 3], at[k * 3 + 1], at[k * 3 + 2]] }));
  };
  const cityOnce = () => {
    const pieces = createPieces();
    const { made, work } = writeBuildings(pieces, buildings, signs);
    for (const one of work) one();
    return { pieces, kits: made.map(({ kit }) => kit) };
  };

  it('has every flat roof on the frame of its building', () => {
    const { pieces, kits } = cityOnce();
    const roofs = new Map(buildings.map((b) => [b.id, new Set()]));
    for (const kit of kits) {
      for (const { id, at } of cornersOf(kit.core)) {
        const piece = pieces.list[id];
        const b = buildings[piece.building];
        const [x, y, z] = at.map((v, k) => v + piece.at[k]);
        const deck = b.ground + b.height - (b.family === 'block' ? 0.85 : 0.5);
        const corner = [[b.x0, x], [b.x1, x], [b.z0, z], [b.z1, z]].filter(([edge, v]) => Math.abs(Math.abs(edge - v) - 0.2) < 1e-3).length === 2;
        if (Math.abs(y - deck) < 1e-3 && corner) roofs.get(b.id).add(piece.kind);
      }
    }
    const flat = buildings.filter((b) => b.family === 'block');
    expect(flat.length).toBeGreaterThan(10);
    for (const b of flat) expect(roofs.get(b.id).has('frame'), `building ${b.id} has no roof surface on its frame`).toBe(true);
    for (const [id, kinds] of roofs) {
      for (const kind of kinds) expect(kind, `the roof surface of building ${id} hangs on a ${kind} and goes with it: write it after core.set({ ...home, ... }) in flatRoof of src/city/roofs.js, because the pen keeps the piece that was set last`).toBe('frame');
    }
  });

  it('writes nothing far outside the piece it belongs to', () => {
    const { pieces, kits } = cityOnce();
    const small = new Set(['furniture', 'sign', 'glass', 'shopfront', 'awning', 'tank', 'dish', 'door', 'railing']);
    for (const kit of kits) for (const name of ['core', 'trim', 'glass', 'clear', 'printed']) for (const { id, at } of cornersOf(kit[name])) {
      const { kind, size, building } = pieces.list[id];
      const out = Math.max(...at.map((v, k) => Math.abs(v) - size[k] / 2));
      if (small.has(kind) && out > 1) throw new Error(`Part of building ${building} is written ${out.toFixed(1)} m outside the ${kind} it belongs to and goes with it: set the piece again before writing it, because the pen in src/city keeps the piece that was set last.`);
    }
  });

  // Checked on every triangle, because one gable wound the wrong way round floated in the flood as a black hole.
  it('has faces that look where their light says, and a back on every wall that can come loose', () => {
    const { pieces, kits } = cityOnce();
    const areas = new Map();
    for (const kit of kits) for (const name of ['core', 'trim', 'printed']) {
      if (!kit[name].corners) continue;
      const geometry = kit[name].geometry();
      const [at, normal, piece] = ['position', 'normal', 'piece'].map((one) => geometry.getAttribute(one).array);
      const { array: index } = geometry.index;
      for (let k = 0; k < index.length; k += 3) {
        const [a, b, c] = [index[k], index[k + 1], index[k + 2]];
        const [ux, uy, uz, vx, vy, vz] = [b, c].flatMap((p) => [0, 1, 2].map((i) => at[p * 3 + i] - at[a * 3 + i]));
        const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const size = Math.hypot(x, y, z);
        const towards = [0, 1, 2].map((i) => (normal[a * 4 + i] + normal[b * 4 + i] + normal[c * 4 + i]) / 381);
        const { kind, building } = pieces.list[piece[a]];
        if (size > 1e-7 && x * towards[0] + y * towards[1] + z * towards[2] < -0.05 * size) throw new Error(`A face of the ${kind} of building ${building} looks away from its own normal, so it is black from one side and missing from the other: write it with quad() of src/city/writer.js, which turns it by the normal it gets.`);
        if (name !== 'core' || !['gable', 'wall', 'infill'].includes(kind)) continue;
        const sum = areas.get(piece[a]) ?? areas.set(piece[a], [0, 0, 0, 0]).get(piece[a]);
        [x, y, z, size].forEach((v, i) => { sum[i] += v; });
      }
    }
    const loose = [...areas].filter(([id]) => buildings[pieces.list[id].building].weak);
    expect(loose.length).toBeGreaterThan(50);
    for (const [id, [x, y, z, all]] of loose) expect(Math.hypot(x, y, z) / all, `the ${pieces.list[id].kind} of building ${pieces.list[id].building} has no back: it floats with either side up, so give it one as in roofs.js or with "back" of face.panel()`).toBeLessThan(0.2);
  });

  it('puts a piece somewhere, takes it away and brings it back', () => {
    const pieces = createPieces();
    const id = pieces.add({ kind: 'car', at: [1, 2, 3], size: [1, 1, 1], yaw: 0.5 });
    const first = pieces.where(id);
    pieces.place(id, [4, 5, 6], [0, 0, 0, 1], BROKEN);
    expect(pieces.where(id)).toEqual({ at: [4, 5, 6], turn: [0, 0, 0, 1], state: BROKEN });
    pieces.setState(id, GONE);
    expect(pieces.where(id).state).toBe(GONE);
    pieces.restart();
    expect(pieces.where(id)).toEqual(first);
    expect(() => pieces.setState(99, GONE)).toThrow(/no piece 99/);
  });
});

describe('things in the street', () => {
  const buildings = createLayout();
  const footprint = ({ x, z, yaw }, [w, , d]) => {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + (a * w * c + b * d * s) / 2, z + (-a * w * s + b * d * c) / 2]);
  };
  const apart = (p, q) => [p, q].some((shape) => shape.some((from, i) => {
    const to = shape[(i + 1) % 4];
    const n = [to[1] - from[1], from[0] - to[0]];
    const spread = (points) => points.map(([x, z]) => x * n[0] + z * n[1]);
    const [a, b] = [spread(p), spread(q)];
    return Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a);
  }));
  const walls = buildings.map((b) => ({ name: `building ${b.id}`, shape: [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]] }));
  const cars = parkedCars(buildings).map((c) => ({ name: `${c.body} at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`, shape: footprint(c, [BODIES[c.body].wide, 1.5, BODIES[c.body].long]) }));
  const standing = { lamp: [0.26, 1, 0.26], pole: [0.3, 1, 0.3] };
  const props = propPlaces(buildings).map((p) => ({ name: `${p.kind} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`, shape: footprint(p, standing[p.kind] ?? PROPS[p.kind].size) }));

  it('has 55 to 60 parked cars that touch nothing', () => {
    expect(cars.length).toBeGreaterThanOrEqual(55);
    expect(cars.length).toBeLessThanOrEqual(60);
    cars.forEach((car, i) => { for (const other of [...cars.slice(i + 1), ...walls, ...props]) expect(apart(car.shape, other.shape), `${car.name} stands in ${other.name}`).toBe(true); });
  });

  it('has every car on the road, along its kerb and facing the way its lane drives', () => {
    for (const car of parkedCars(buildings)) {
      const name = `${car.body} at ${car.x.toFixed(1)}, ${car.z.toFixed(1)}`;
      for (const [x, z] of footprint(car, [BODIES[car.body].wide, 1.5, BODIES[car.body].long])) expect(isRoad(x, z), `${name} stands on the kerb`).toBe(true);
      const ahead = [-Math.sin(car.yaw), -Math.cos(car.yaw)];
      const right = [-ahead[1], ahead[0]];
      expect(Math.max(...ahead.map(Math.abs)), `${name} stands across`).toBeGreaterThan(0.99);
      expect(isRoad(car.x + right[0] * 1.6, car.z + right[1] * 1.6), `${name} has no kerb at its right`).toBe(false);
    }
  });

  it('has no prop inside a wall or another prop', () => {
    const hits = [];
    props.forEach((p, i) => { for (const other of [...props.slice(i + 1), ...walls]) if (!apart(p.shape, other.shape)) hits.push(`${p.name} stands in ${other.name}`); });
    expect(hits.filter((hit) => !/^fence.*fence|^parasol|sunbed.*parasol/.test(hit))).toEqual([]);
  });
});

describe('clock', () => {
  it('moves in whole steps, stops while paused and starts again from zero', () => {
    const seen = [];
    let restarts = 0;
    const clock = createClock({ onStep: (time) => seen.push(time), onRestart: () => { restarts++; } });
    for (let k = 0; k < 144; k++) clock.tick(1 / 144);
    expect(clock.steps).toBeGreaterThanOrEqual(59);
    expect(clock.steps).toBeLessThanOrEqual(60);
    clock.pause();
    const { steps } = clock;
    clock.tick(1);
    expect(clock.steps).toBe(steps);
    clock.play();
    clock.tick(1);
    expect(clock.steps).toBe(steps + 4);
    clock.restart();
    expect([clock.time, restarts, seen[1]]).toEqual([0, 1, STEP]);
  });
});

describe('sea level script', () => {
  it('meets its keys and never passes them', () => {
    const levels = SEA_KEYS.map(([, level]) => level);
    for (const [time, level] of SEA_KEYS) expect(incoming(time)).toBeCloseTo(level, 6);
    for (let t = -LEAD_IN; t < 400; t += 0.1) {
      expect(incoming(t)).toBeLessThanOrEqual(Math.max(...levels) + 1e-9);
      expect(incoming(t)).toBeGreaterThanOrEqual(Math.min(...levels) - 1e-9);
    }
    expect(phaseAt(0)).toBe('Calm sea');
  });

  it('first bares the sea bed, then floods the shore road, on one line of ground', () => {
    const ground = Array.from({ length: 450 }, (_, i) => mean(GRID.x0 + 2 * i + 1));
    const line = createLine({ ground, dx: 2, rough: (i) => (GRID.x0 + 2 * i > WALL_X ? 0.05 : 0.022), sea: (t) => incoming(t - LEAD_IN) });
    const shore = () => GRID.x0 + 2 * [...line.h].findIndex((h) => h < 0.08);
    const road = Math.round((76 - GRID.x0) / 2);
    let bared = 0;
    let deepest = 0;
    let arrives = null;
    while (line.time < LEAD_IN + 100) {
      line.step(1 / 30);
      const time = line.time - LEAD_IN;
      expect(Math.min(...line.h)).toBeGreaterThanOrEqual(0);
      if (time < 45) bared = Math.min(bared, shore());
      if (time < 40) expect(line.h[road]).toBe(0);
      if (line.h[road] > 0.3) arrives ??= time;
      deepest = Math.max(deepest, line.h[road]);
    }
    expect(bared).toBeLessThan(-65);
    expect(arrives).toBeGreaterThan(46);
    expect(arrives).toBeLessThan(60);
    // Lower than in the city, because one line of ground has no houses that hold the water back.
    expect(deepest).toBeGreaterThan(3);
    expect(deepest).toBeLessThan(8);
  });
});
