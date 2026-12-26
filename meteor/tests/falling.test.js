import { beforeAll, describe, expect, it } from 'vitest';
import { writeBuildings } from '../src/city/city.js';
import { createLayout } from '../src/city/layout.js';
import { createPieces } from '../src/city/pieces.js';
import { SETTLE, STRIDE, fallsOf, placeOf } from '../src/damage/falling.js';
import { createRubble, isRuin } from '../src/damage/rubble.js';
import { afterGround } from '../src/damage/rubble-mesh.js';

const signs = { names: ['shop'], posters: Array(8).fill(0), corners: () => Array(4).fill([0, 0, 0, 0]) };

function town() {
  const pieces = createPieces();
  const buildings = createLayout();
  for (const one of writeBuildings(pieces, buildings, signs).work) one();
  const rubble = createRubble(buildings, afterGround);
  return { list: pieces.list, buildings, rubble, paths: fallsOf(pieces.list, buildings, rubble) };
}

const turned = ([x, y, z], [a, b, c, d]) => {
  const [u, v, w] = [b * z - c * y + d * x, c * x - a * z + d * y, a * y - b * x + d * z];
  return [x + 2 * (b * w - c * v), y + 2 * (c * u - a * w), z + 2 * (a * v - b * u)];
};

function cornersAt(paths, part, since) {
  const [x, y, z, ...q] = placeOf(paths, part.id, part.at, since);
  const [x0, y0, z0, x1, y1, z1] = part.box;
  return Array.from({ length: 8 }, (_, n) => turned([n & 1 ? x1 : x0, n & 2 ? y1 : y0, n & 4 ? z1 : z0], q).map((v, k) => v + [x, y, z][k]));
}

const middleAt = (paths, part, since) => cornersAt(paths, part, since).reduce((sum, c) => sum.map((v, k) => v + c[k] / 8), [0, 0, 0]);
const wrongOf = (list) => list.slice(0, 6);

describe('the falling parts of the ruins', () => {
  let list, buildings, rubble, paths, falling, ruins;
  const timing = (part) => ({ front: paths[part.id * STRIDE + 11], go: paths[part.id * STRIDE + 3], land: paths[part.id * STRIDE + 7] });

  beforeAll(() => {
    ({ list, buildings, rubble, paths } = town());
    ruins = new Map(buildings.filter(isRuin).map((b) => [b.id, b]));
    falling = list.filter((p) => p.falls !== undefined && ruins.has(p.building));
  }, 60000);

  it('each have a path, and nothing else has one', () => {
    expect(falling.length).toBeGreaterThan(30000);
    expect(wrongOf(falling.filter((p) => !paths[p.id * STRIDE + 15]).map((p) => `${p.kind} of house ${p.building}`))).toEqual([]);
    expect(list.filter((p) => paths[p.id * STRIDE + 15]).length).toBe(falling.length);
  });

  it('stand at home until the front is there and lie still after they have landed', () => {
    const early = [], moving = [];
    for (const part of falling) {
      const { front, land } = timing(part);
      const before = placeOf(paths, part.id, part.at, front - 1e-3);
      if (Math.hypot(...before.slice(0, 3).map((v, k) => v - part.at[k])) > 1e-4 || Math.abs(before[6] - 1) > 1e-6) early.push(part.kind);
      const rest = placeOf(paths, part.id, part.at, land + SETTLE);
      const later = placeOf(paths, part.id, part.at, land + SETTLE + 20);
      if (rest.some((v, k) => Math.abs(v - later[k]) > 1e-5)) moving.push(part.kind);
    }
    expect(wrongOf(early)).toEqual([]);
    expect(wrongOf(moving)).toEqual([]);
  });

  it('move without a jump, and do not stop dead where they land', () => {
    const jumps = [], stops = [];
    const step = 1 / 240;
    for (let n = 0; n < falling.length; n += 7) {
      const part = falling[n];
      const { front, land } = timing(part);
      let was = placeOf(paths, part.id, part.at, front);
      for (let t = front + step; t < land + SETTLE + 0.05; t += step) {
        const now = placeOf(paths, part.id, part.at, t);
        const moved = Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]);
        if (moved > 40 * step) jumps.push(`${part.kind} of house ${part.building} goes ${moved.toFixed(2)} m at ${t.toFixed(2)} s`);
        was = now;
      }
      const [a, b, c] = [land - step, land, land + step].map((t) => placeOf(paths, part.id, part.at, t));
      const [into, out] = [Math.hypot(b[0] - a[0], b[2] - a[2]), Math.hypot(c[0] - b[0], c[2] - b[2])];
      if (into > 3 * step && out < into * 0.6) stops.push(`${part.kind}: ${(into / step).toFixed(1)} m/s before landing, ${(out / step).toFixed(1)} after`);
    }
    expect(wrongOf(jumps)).toEqual([]);
    expect(wrongOf(stops)).toEqual([]);
  });

  it('do not let go before what is under them', () => {
    const early = [];
    for (const [id] of ruins) {
      const own = falling.filter((p) => p.building === id && ['shard', 'roof', 'lid'].includes(p.kind));
      const boxes = own.map((p) => ({ p, go: timing(p).go, low: p.at.map((v, k) => v + p.box[k]), high: p.at.map((v, k) => v + p.box[k + 3]) }));
      for (const above of boxes) {
        for (const below of boxes) {
          const under = below.high[1] < (above.low[1] + above.high[1]) / 2 && [0, 2].every((k) => Math.min(above.high[k], below.high[k]) - Math.max(above.low[k], below.low[k]) > 0.1);
          if (under && below.go > above.go + 1e-4) early.push(`${above.p.kind} of house ${id} goes at ${above.go.toFixed(2)} s over a ${below.p.kind} that goes at ${below.go.toFixed(2)} s`);
        }
      }
    }
    expect(early.length, wrongOf(early).join('\n')).toBe(0);
  });

  it('let go in their own time, the side toward the blast first', () => {
    const torn = [...ruins.values()].filter((b) => b.fate.ring === 'torn');
    let ordered = 0;
    for (const b of torn) {
      const [ax, az] = b.fate.away;
      const own = falling.filter((p) => p.building === b.id && p.kind === 'shard');
      const depth = (p) => (p.at[0] - (b.x0 + b.x1) / 2) * ax + (p.at[2] - (b.z0 + b.z1) / 2) * az;
      const sorted = [...own].sort((p, q) => depth(p) - depth(q));
      const third = Math.floor(sorted.length / 3);
      const mean = (parts) => parts.reduce((sum, p) => sum + timing(p).go - timing(p).front, 0) / parts.length;
      if (mean(sorted.slice(0, third)) + 0.15 < mean(sorted.slice(-third))) ordered++;
      const goes = new Set(own.map((p) => timing(p).go.toFixed(2)));
      expect(goes.size, `house ${b.id} comes apart at only ${goes.size} moments`).toBeGreaterThan(Math.min(12, own.length / 3));
    }
    expect(ordered / torn.length).toBeGreaterThan(0.85);
  });

  it('come to lie on the ground or the rubble, not in the air and not sunk away', () => {
    const hanging = [], buried = [];
    for (const part of falling) {
      const corners = cornersAt(paths, part, 100);
      const [x, y, z] = middleAt(paths, part, 100);
      // Or a beam that rests with its middle on a crest would count as hanging.
      const thinnest = Math.min(...[0, 1, 2].map((k) => (part.box[k + 3] - part.box[k]) / 2));
      const clear = Math.min(y - thinnest - rubble.top(x, z), ...corners.map(([px, py, pz]) => py - rubble.top(px, pz)));
      const home = part.at[1] + (part.box[1] + part.box[4]) / 2;
      if (clear > 0.15) hanging.push(`${part.kind} of house ${part.building} is ${clear.toFixed(2)} m over the rubble at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      if (y < rubble.top(x, z) - 0.15 && y < home - 0.15) buried.push(`${part.kind} of house ${part.building} is ${(rubble.top(x, z) - y).toFixed(2)} m deep`);
    }
    expect(hanging.length / falling.length, wrongOf(hanging).join('\n')).toBeLessThan(0.002);
    expect(buried.length / falling.length, wrongOf(buried).join('\n')).toBeLessThan(0.02);
  });

  it('do not pass through a wall that stands, or end in a house that does', () => {
    const through = [], inside = [];
    const whole = buildings.filter((b) => !isRuin(b) && b.fate.ring !== 'heap');
    const stands = (b, x, z) => (isRuin(b) ? b.fate.standsTo(x, z) : b.height);
    for (let n = 0; n < falling.length; n += 5) {
      const part = falling[n];
      const { go, land } = timing(part);
      const rest = middleAt(paths, part, 100);
      const home = [part.at[0] + (part.box[0] + part.box[3]) / 2, part.at[2] + (part.box[2] + part.box[5]) / 2];
      for (const b of whole) if (rest[0] > b.x0 && rest[0] < b.x1 && rest[2] > b.z0 && rest[2] < b.z1 && rest[1] < b.ground + b.height) inside.push(`${part.kind} in house ${b.id}`);
      let was = placeOf(paths, part.id, part.at, go);
      for (let k = 1; k <= 24; k++) {
        const now = placeOf(paths, part.id, part.at, go + ((land + SETTLE - go) * k) / 24);
        for (const b of buildings) {
          if (Math.min(was[0], now[0]) > b.x1 || Math.max(was[0], now[0]) < b.x0 || Math.min(was[2], now[2]) > b.z1 || Math.max(was[2], now[2]) < b.z0) continue;
          for (const [axis, at] of [[0, b.x0], [0, b.x1], [2, b.z0], [2, b.z1]]) {
            if ((was[axis] - at) * (now[axis] - at) >= 0) continue;
            // Out of its own wall or a window in it.
            if (b.id === part.building && Math.abs(home[axis / 2] - at) < 0.6) continue;
            const share = (at - was[axis]) / (now[axis] - was[axis]);
            const cross = was.map((v, i) => v + (now[i] - v) * share);
            const other = axis ? 0 : 2;
            const [low, high] = axis ? [b.x0, b.x1] : [b.z0, b.z1];
            if (cross[other] < low || cross[other] > high) continue;
            const inward = at === (axis ? b.z0 : b.x0) ? 0.1 : -0.1;
            const top = axis ? stands(b, cross[0], at + inward) : stands(b, at + inward, cross[2]);
            if (top > 0.8 && cross[1] < b.ground + top - 0.2) through.push(`${part.kind} of house ${part.building} through a wall of house ${b.id} at ${cross.map((v) => v.toFixed(1))}, which stands ${top.toFixed(1)} m`);
          }
        }
        was = now;
      }
    }
    const share = falling.length / 5;
    expect(inside.length / share, wrongOf(inside).join('\n')).toBeLessThan(0.002);
    expect(through.length / share, wrongOf(through).join('\n')).toBeLessThan(0.01);
  });

  it('come out the same every time', () => {
    const again = town();
    expect(again.paths.length).toBe(paths.length);
    expect(again.paths.findIndex((v, i) => v !== paths[i])).toBe(-1);
  }, 60000);
});
