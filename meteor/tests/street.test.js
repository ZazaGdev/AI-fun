import { describe, expect, it } from 'vitest';
import { farHouses } from '../src/city/far.js';
import { createLayout } from '../src/city/layout.js';
import { phaseOf, setAt, sinceAtStep, sinceOf } from '../src/cloud/street-phase.js';
import { FEED, GRID, RIM, boxesOf, drizzleAt, feedAt, feedShape, feedTable, floorAt, laidAt, landMap, openShares, rimAt, roughAt } from '../src/cloud/street-map.js';
import { CRATER } from '../src/blast/crater.js';
import { CROSS, HIT, LANES, MAIN, groundHeight } from '../src/ground/height.js';

const buildings = createLayout();
const boxes = boxesOf(buildings, farHouses());
const shares = openShares(boxes);
const cellOf = (x, z) => (Math.floor((z - GRID.z0) / GRID.cell) * GRID.cells + Math.floor((x - GRID.x0) / GRID.cell)) * 4;
const read = (x, z) => [...shares.slice(cellOf(x, z), cellOf(x, z) + 4)];

describe('the open shares of the street dust', () => {
  it('leaves every street open from end to end', () => {
    for (let x = 200; x < 300; x += GRID.cell) {
      const [east, , area] = read(x, MAIN.z);
      expect([east, area], `the main street is shut at x ${x}: a house box reaches into it`).toEqual([1, 1]);
    }
    for (const lane of LANES) {
      for (let x = 190; x < 290; x += GRID.cell) expect(read(x, lane)[0], `lane z ${lane} is shut at x ${x}`).toBeGreaterThan(0.9);
    }
    for (const cross of CROSS) {
      for (let z = -140; z < 140; z += GRID.cell) expect(read(cross, z)[1], `cross street x ${cross} is shut at z ${z}`).toBeGreaterThan(0.9);
    }
  });

  it('closes a house in its middle and lets part through where a wall cuts a cell', () => {
    const big = buildings.filter((b) => b.x1 - b.x0 > 8 && b.z1 - b.z0 > 8);
    expect(big.length).toBeGreaterThan(50);
    for (const b of big) {
      const [east, south, area, roof] = read((b.x0 + b.x1) / 2 - 1, (b.z0 + b.z1) / 2 - 1);
      expect([east, south, area], 'a cell in the middle of a house is open: openShares misses its box').toEqual([0, 0, 0]);
      expect(roof).toBeGreaterThanOrEqual(b.height - 1e-3);
    }
    const partly = shares.filter((v, k) => k % 4 === 2 && v > 0.1 && v < 0.9).length;
    expect(partly, 'no cell is partly open: shares have become yes or no, and alleys will shut').toBeGreaterThan(400);
  });
});

describe('the floor and the low sun', () => {
  const sun = { x: -0.95, y: 0.105, z: 0.294 };
  const small = { cells: 40, cell: 2, x0: 200, z0: -36 };
  const land = landMap(boxes, sun, small);

  it('follows the ground, the crater and a level sea', () => {
    expect(floorAt(250, MAIN.z)).toBeCloseTo(groundHeight(250, MAIN.z), 6);
    expect(floorAt(HIT.x, HIT.z)).toBeLessThan(groundHeight(HIT.x, HIT.z) - CRATER.depth + 2);
    expect(floorAt(-60, 0)).toBe(0);
  });

  it('puts the lane behind a house in shadow and leaves a roof in the sun', () => {
    let shaded = 0;
    for (let k = 0; k < small.cells ** 2; k++) {
      const [floor, lit, roof] = land.slice(k * 4, k * 4 + 3);
      expect(lit).toBeGreaterThanOrEqual(floor - 1e-4);
      if (!roof && lit > floor + 3) shaded++;
    }
    expect(shaded, 'no open cell lies in a house shadow: landMap looks away from the sun').toBeGreaterThan(100);
  });
});

describe('the drag of the open shore', () => {
  it('lies in patches by the sea and nowhere among the houses', () => {
    const shore = [];
    for (let x = 0; x < 55; x += 6) for (let z = -120; z <= 120; z += 6) shore.push(roughAt(x, z));
    expect(shore.filter((v) => v < 0.1).length, 'the whole shore drags, so no tongue can run out of it: narrow the smooth() in roughAt').toBeGreaterThan(shore.length * 0.15);
    expect(shore.filter((v) => v > 0.6).length, 'nothing drags on the shore, so the dust spreads as one disc: see roughAt').toBeGreaterThan(shore.length * 0.15);
    expect(roughAt(HIT.x + 40, HIT.z - 60), 'the town drags: its houses already part the dust').toBe(0);
  });
});

describe('the feed of the street dust', () => {
  it('throws the wall for about five seconds, then breathes until 40 s', () => {
    expect(feedAt(0).burst).toBe(0);
    expect(feedAt(1).burst).toBe(1);
    expect(feedAt(5.5).burst).toBe(0);
    expect(feedAt(12).foot).toBe(1);
    expect(feedAt(FEED.until + 1)).toEqual({ burst: 0, foot: 0 });
  });

  it('is uneven by angle and has no seam where the angle turns round', () => {
    const all = Array.from({ length: 360 }, (_, k) => feedShape((k / 360) * Math.PI * 2 - Math.PI).uneven);
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.4);
    expect(Math.abs(feedShape(-Math.PI).uneven - feedShape(Math.PI).uneven)).toBeLessThan(1e-9);
    expect(feedTable(64)).toHaveLength(256);
  });
});

describe('the dust that settles', () => {
  it('lies thick near the hit, thins outward and ends at 300 m', () => {
    expect(laidAt(0)).toBeCloseTo(0.86, 6);
    for (const [r, cover] of [[60, 0.8], [150, 0.5], [230, 0.2]]) expect(laidAt(r), `the cover at ${r} m is not what the plan asks: see LAID in src/cloud/street-map.js`).toBeCloseTo(cover, 6);
    for (const r of [300, 320, 1000]) expect(laidAt(r)).toBe(0);
    for (let r = 1; r < 320; r++) expect(laidAt(r), `the cover grows again at ${r} m: the distances in LAID must rise and its values fall`).toBeLessThanOrEqual(laidAt(r - 1));
  });

  it('drifts down over the whole town only after the wall has passed, and more with time', () => {
    for (const since of [-1, 0, 10, 22]) expect(drizzleAt(since)).toBe(0);
    expect(drizzleAt(60)).toBeGreaterThan(0.1);
    expect(drizzleAt(130)).toBeCloseTo(1.1, 6);
    expect(drizzleAt(400)).toBeCloseTo(1.1, 6);
    for (let since = 1; since < 200; since++) expect(drizzleAt(since), 'drizzle falls while time runs on, so settled dust would leave the town again').toBeGreaterThanOrEqual(drizzleAt(since - 1));
  });
});

describe('the border of the street dust', () => {
  it('ends before the grid does, ragged, and never shows at the very border', () => {
    for (const ragged of [-40, 0, 40, 200]) {
      expect(rimAt(0, ragged), 'dust shows at the border of the grid as a ruled line: rimAt must be 0 there whatever the noise says').toBe(0);
      expect(rimAt(-1, ragged)).toBe(0);
    }
    expect(rimAt(RIM.gone, 0)).toBe(0);
    expect(rimAt(RIM.full, 0)).toBe(1);
    expect(rimAt(30, 20), 'the noise does not move the end of the dust').toBeGreaterThan(rimAt(30, -20));
    expect(rimAt(200, 0)).toBe(1);
  });
});

describe('the clock of the street dust', () => {
  it('steps in thirtieths, then in fifteenths after a minute', () => {
    expect(sinceAtStep(30)).toBe(1);
    expect(sinceAtStep(1801) - sinceAtStep(1800)).toBeCloseTo(1 / 15, 9);
  });

  it('renews each set of carried noise where it does not show', () => {
    for (const since of [0.4, 3, 15, 21.3, 25, 90]) {
      expect(sinceOf(phaseOf(since))).toBeCloseTo(since, 6);
      const [a, b] = [setAt(since, 0), setAt(since, 1)];
      expect(a.weight + b.weight).toBeCloseTo(1, 9);
    }
    for (let step = 1; step < 3000; step++) {
      for (const set of [0, 1]) {
        const [before, after] = [setAt(sinceAtStep(step - 1), set), setAt(sinceAtStep(step), set)];
        if (after.cycle !== before.cycle) expect(Math.max(before.weight, after.weight), 'a set is renewed while it shows').toBeLessThan(0.15);
      }
    }
  });
});
