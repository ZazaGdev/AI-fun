import { describe, expect, it } from 'vitest';
import { createLayout, inside } from '../src/city/layout.js';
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
    expect(groundHeight(WALL_X + 1, 5)).toBeCloseTo(WALL_TOP, 1);
    expect(groundHeight(CITY_END + 95, 5)).toBeGreaterThan(15);
  });

  it('has kerbs and is the same on every call', () => {
    expect(groundHeight(SHORE_ROAD.from - 0.1, 9) - groundHeight(SHORE_ROAD.from + 0.1, 9)).toBeCloseTo(KERB, 1);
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
