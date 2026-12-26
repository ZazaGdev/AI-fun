import { beforeAll, describe, expect, it } from 'vitest';
import { writeBuildings } from '../src/city/city.js';
import { createLayout } from '../src/city/layout.js';
import { createPieces } from '../src/city/pieces.js';
import { STRIDE, fallsOf, placeOf } from '../src/damage/falling.js';
import { LUMP_STRIDE, lumpAt } from '../src/damage/pouring.js';
import { rubbleData, settleRubble } from '../src/damage/rubble-mesh.js';
import { isRuin } from '../src/damage/rubble.js';

const signs = { names: ['shop'], posters: Array(8).fill(0), corners: () => Array(4).fill([0, 0, 0, 0]) };

function town() {
  const pieces = createPieces();
  const buildings = createLayout();
  for (const one of writeBuildings(pieces, buildings, signs).work) one();
  const data = rubbleData(buildings);
  const paths = fallsOf(pieces.list, buildings, data.rubble);
  settleRubble(data, buildings, pieces.list, paths);
  const lumps = data.blocks.flatMap(({ data: rows, houses, count }) => Array.from({ length: count }, (_, n) => ({
    rows, n, house: houses[n], at: [rows[n * LUMP_STRIDE], rows[n * LUMP_STRIDE + 1], rows[n * LUMP_STRIDE + 2]],
    long: Math.max(...rows.slice(n * LUMP_STRIDE + 8, n * LUMP_STRIDE + 11)), go: rows[n * LUMP_STRIDE + 23], land: rows[n * LUMP_STRIDE + 27],
  })));
  return { list: pieces.list, buildings, rubble: data.rubble, blocks: data.blocks, paths, lumps };
}

const turned = ([x, y, z], [a, b, c, d]) => {
  const [u, v, w] = [b * z - c * y + d * x, c * x - a * z + d * y, a * y - b * x + d * z];
  return [x + 2 * (b * w - c * v), y + 2 * (c * u - a * w), z + 2 * (a * v - b * u)];
};

const wrongOf = (list) => list.slice(0, 6).join('\n');
const startOf = (lump) => lumpAt(lump.rows, lump.n, lump.go);

describe('the rubble coming down', () => {
  let list, buildings, rubble, blocks, paths, lumps, ruins;

  beforeAll(() => {
    ({ list, buildings, rubble, blocks, paths, lumps } = town());
    ruins = new Map(buildings.filter(isRuin).map((b) => [b.id, b]));
  }, 60000);

  it('breaks out of a falling wall or floor of its house, above where it comes to lie', () => {
    const parts = new Map();
    for (const p of list) {
      if (!paths[p.id * STRIDE + 15] || !['shard', 'roof', 'lid'].includes(p.kind)) continue;
      if (!parts.has(p.building)) parts.set(p.building, []);
      parts.get(p.building).push(p);
    }
    const away = [], rising = [], outside = [], bare = [];
    let asked = 0, slabs = 0;
    for (let i = 0; i < lumps.length; i += 29) {
      const lump = lumps[i];
      const b = ruins.get(lump.house);
      const from = startOf(lump);
      asked++;
      // A slab is large enough to be seen appearing on a wall or roof, so it has to start hidden inside the house instead.
      const slab = lump.long > 0.8;
      if (slab) {
        slabs++;
        const within = from[0] > b.x0 && from[0] < b.x1 && from[2] > b.z0 && from[2] < b.z1;
        const under = from[1] + lump.long / 2 < Math.max(b.ground + b.height, lump.at[1] + 1 + lump.long / 2);
        if (!within || !under) bare.push(`a slab of ${lump.long.toFixed(1)} m of house ${b.id} appears at ${from.slice(0, 3).map((v) => v.toFixed(1))} at ${lump.go.toFixed(2)} s in the open`);
      }
      const near = slab || parts.get(b.id).some((p) => {
        const at = placeOf(paths, p.id, p.at, lump.go);
        return Math.hypot(...[0, 1, 2].map((k) => Math.max(0, p.box[k] - (from[k] - at[k]), from[k] - at[k] - p.box[k + 3]))) < 0.5;
      });
      if (!near) away.push(`a lump of house ${b.id} appears at ${from.slice(0, 3).map((v) => v.toFixed(1))} at ${lump.go.toFixed(2)} s with no part there`);
      if (from[1] < lump.at[1] + 0.4) rising.push(`a lump of house ${b.id} starts ${(lump.at[1] - from[1]).toFixed(2)} m under its place`);
      if (from[0] < b.x0 - 3.5 || from[0] > b.x1 + 3.5 || from[2] < b.z0 - 3.5 || from[2] > b.z1 + 3.5) outside.push(`a lump of house ${b.id} starts at ${from.slice(0, 3).map((v) => v.toFixed(1))}`);
    }
    expect(bare.length / slabs, wrongOf(bare)).toBeLessThan(0.03);
    expect(away.length / (asked - slabs), wrongOf(away)).toBeLessThan(0.03);
    expect(rising.length, wrongOf(rising)).toBe(0);
    expect(outside.length / asked, wrongOf(outside)).toBeLessThan(0.002);
  });

  it('is not seen before it lets go, moves without a jump and ends where it lay before', () => {
    const wrong = [];
    const step = 1 / 240;
    for (let i = 0; i < lumps.length; i += 23) {
      const { rows, n, go, land, at, house } = lumps[i];
      if (lumpAt(rows, n, go - 1e-3) !== null) wrong.push(`a lump of house ${house} is drawn before it lets go`);
      let was = lumpAt(rows, n, go);
      for (let t = go + step; t < land + 0.4; t += step) {
        const now = lumpAt(rows, n, t);
        const moved = Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]);
        if (moved > 40 * step) wrong.push(`a lump of house ${house} goes ${moved.toFixed(2)} m at ${t.toFixed(2)} s`);
        was = now;
      }
      const rest = lumpAt(rows, n, 100);
      if (Math.hypot(...at.map((v, k) => rest[k] - v)) > 1e-3 || Math.abs(rest[6] - 1) > 1e-6) wrong.push(`a lump of house ${house} ends off its place`);
    }
    expect(wrong.length, wrongOf(wrong)).toBe(0);
  });

  it('comes to lie only where the heap has grown, so that no lump hangs in the air', () => {
    const hanging = lumps.filter(({ at, land }) => rubble.liftAt(at[0], at[2], land) < rubble.heightAt(at[0], at[2]) - 0.02)
      .map(({ at, land, house }) => `a lump of house ${house} lands at ${land.toFixed(2)} s on a heap that is ${rubble.liftAt(at[0], at[2], land).toFixed(2)} of ${rubble.heightAt(at[0], at[2]).toFixed(2)} m high`);
    expect(hanging.length, wrongOf(hanging)).toBe(0);
  });

  it('does not fly through a wall that stands', () => {
    const through = [];
    let asked = 0;
    for (let i = 0; i < lumps.length; i += 7) {
      const { rows, n, go, land, house } = lumps[i];
      if (ruins.get(house).fate.ring !== 'torn') continue;
      asked++;
      let was = lumpAt(rows, n, go);
      for (let k = 1; k <= 24; k++) {
        const now = lumpAt(rows, n, go + ((land + 0.35 - go) * k) / 24);
        for (const b of buildings) {
          if (Math.min(was[0], now[0]) > b.x1 || Math.max(was[0], now[0]) < b.x0 || Math.min(was[2], now[2]) > b.z1 || Math.max(was[2], now[2]) < b.z0) continue;
          for (const [axis, at] of [[0, b.x0], [0, b.x1], [2, b.z0], [2, b.z1]]) {
            if ((was[axis] - at) * (now[axis] - at) >= 0) continue;
            const share = (at - was[axis]) / (now[axis] - was[axis]);
            const cross = was.map((v, c) => v + (now[c] - v) * share);
            const other = axis ? 0 : 2;
            const [low, high] = axis ? [b.x0, b.x1] : [b.z0, b.z1];
            if (cross[other] < low || cross[other] > high) continue;
            const inward = at === (axis ? b.z0 : b.x0) ? 0.1 : -0.1;
            const top = !isRuin(b) ? b.height : axis ? b.fate.standsTo(cross[0], at + inward) : b.fate.standsTo(at + inward, cross[2]);
            if (top > 0.8 && cross[1] < b.ground + top - 0.2) through.push(`a lump of house ${house} through a wall of house ${b.id} at ${cross.slice(0, 3).map((v) => v.toFixed(1))}, which stands ${top.toFixed(1)} m`);
          }
        }
        was = now;
      }
    }
    expect(through.length / asked, wrongOf(through)).toBeLessThan(0.002);
  });

  it('lets the heap grow from nothing as its house comes down, and be whole a few seconds later', () => {
    const wrong = [];
    const { x0, z0, nx, high, owner, houses } = rubble;
    for (let k = 0; k < high.length; k += 13) {
      if (high[k] < 0.3) continue;
      const x = x0 + (k % nx) * 0.6, z = z0 + Math.floor(k / nx) * 0.6;
      const b = houses[owner[k]];
      const front = b.fate.arrival;
      const full = rubble.heightAt(x, z);
      // Out in the open a heap that grows before the walls have gone is seen to come up out of the street.
      const open = x < b.x0 - 0.6 || x > b.x1 + 0.6 || z < b.z0 - 0.6 || z > b.z1 + 0.6;
      const early = rubble.liftAt(x, z, front + (open ? 0.25 : 0.05));
      if (early > 0.02) wrong.push(`${early.toFixed(2)} m of heap are there before anything can have fallen at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      let was = rubble.liftAt(x, z, front);
      for (let t = front + 0.1; t < front + 2.6; t += 0.1) {
        const now = rubble.liftAt(x, z, t);
        if (now < was - 1e-6 || now - was > full * 0.4 + 0.02) wrong.push(`the heap at ${x.toFixed(1)}, ${z.toFixed(1)} goes from ${was.toFixed(2)} to ${now.toFixed(2)} m at ${t.toFixed(1)} s`);
        was = now;
      }
      if (Math.abs(was - full) > 0.02) wrong.push(`the heap at ${x.toFixed(1)}, ${z.toFixed(1)} is ${was.toFixed(2)} of ${full.toFixed(2)} m high long after`);
    }
    expect(wrong.length, wrongOf(wrong)).toBe(0);
  });

  it('is there under the large parts that come down on it', () => {
    const hanging = [];
    let asked = 0;
    for (const p of list) {
      if (!paths[p.id * STRIDE + 15] || Math.max(...[0, 1, 2].map((k) => p.box[k + 3] - p.box[k])) < 0.8) continue;
      asked++;
      const land = paths[p.id * STRIDE + 7];
      const [x, y, z, ...q] = placeOf(paths, p.id, p.at, land);
      const middle = turned([0, 1, 2].map((k) => (p.box[k] + p.box[k + 3]) / 2), q);
      const thin = Math.min(...[0, 1, 2].map((k) => (p.box[k + 3] - p.box[k]) / 2));
      // How high over the ground the heap has to be there to hold the part.
      const needed = Math.min(rubble.heightAt(x, z), y + middle[1] - thin - rubble.ground(x, z));
      const short = needed - rubble.liftAt(x, z, land + 0.3);
      if (short > 0.4) hanging.push(`${p.kind} of house ${p.building} still hangs ${short.toFixed(2)} m up 0.3 s after it landed`);
    }
    expect(hanging.length / asked, wrongOf(hanging)).toBeLessThan(0.02);
  });

  it('comes out the same every time', () => {
    const again = town();
    expect(again.blocks.length).toBe(blocks.length);
    expect(again.blocks.findIndex((block, i) => block.data.some((v, k) => v !== blocks[i].data[k]))).toBe(-1);
  }, 60000);
});
