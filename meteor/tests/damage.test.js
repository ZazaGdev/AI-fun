import { beforeAll, describe, expect, it } from 'vitest';
import { writeBuildings } from '../src/city/city.js';
import { createLayout } from '../src/city/layout.js';
import { createPieces } from '../src/city/pieces.js';
import { sidesOf } from '../src/city/facade.js';
import { fateOf } from '../src/damage/fate.js';
import { THIN, areaOf, cutPlate, rect, slabsOfRing, thickness } from '../src/damage/shatter.js';
import { HIT } from '../src/ground/height.js';
import { randomFrom } from '../src/ground/noise.js';

const signs = { names: ['shop'], posters: Array(8).fill(0), corners: () => Array(4).fill([0, 0, 0, 0]) };
const offHit = (b) => Math.hypot(Math.max(b.x0 - HIT.x, 0, HIT.x - b.x1), Math.max(b.z0 - HIT.z, 0, HIT.z - b.z1));

describe('what each house comes to', () => {
  const buildings = createLayout();
  const fates = buildings.map((b) => ({ b, ...fateOf(b, buildings) }));

  it('goes by the distance from the hit', () => {
    const nearest = [...fates].sort((one, other) => offHit(one.b) - offHit(other.b)).slice(0, 5);
    expect(nearest.map((f) => f.ring)).toEqual(Array(5).fill('heap'));
    const at = (far, family) => {
      const house = { id: 1, family, height: 9, x0: HIT.x + far, x1: HIT.x + far + 10, z0: HIT.z - 5, z1: HIT.z + 5, ground: 3 };
      return fateOf(house, [house]).ring;
    };
    expect([30, 120, 170, 231].map((far) => at(far, 'house'))).toEqual(['heap', 'torn', 'stripped', 'cracked']);
    expect(at(120, 'timber'), 'a timber house comes to one ring worse than one of brick').toBe('heap');
    const outside = fates.filter(({ b }) => Math.hypot((b.x0 + b.x1) / 2 - HIT.x, (b.z0 + b.z1) / 2 - HIT.z) > 230);
    expect(outside.map((f) => f.ring), 'see LEAST in damage/fate.js').toEqual(outside.map(() => 'cracked'));
  });

  it('leaves walls standing between the ground and the eaves', () => {
    const wrong = [];
    for (const { b, standsTo } of fates) {
      const random = randomFrom(b.id + 3);
      for (let i = 0; i < 200; i++) {
        const [x, z] = [b.x0 + random() * (b.x1 - b.x0), b.z0 + random() * (b.z1 - b.z0)];
        const h = standsTo(x, z);
        if (!(h >= 0 && h <= b.height)) wrong.push(`house ${b.id}: ${h} of ${b.height} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
    expect(wrong.slice(0, 8)).toEqual([]);
  });
});

describe('a plate broken into shards', () => {
  it('keeps its area and makes no splinter thinner than it may', () => {
    const random = randomFrom(41);
    let shards = 0;
    for (let i = 0; i < 300; i++) {
      const [wide, high] = [0.2 + random() * 8, 0.2 + random() * 6];
      const cut = cutPlate(rect(0, wide, 0, high), random);
      shards += cut.length;
      expect(cut.reduce((sum, ring) => sum + areaOf(slabsOfRing(ring)), 0)).toBeCloseTo(wide * high, 6);
      for (const ring of cut) expect(thickness(ring), `${wide.toFixed(2)} by ${high.toFixed(2)} m`).toBeGreaterThanOrEqual(THIN);
    }
    expect(shards).toBeGreaterThan(900);
  });
});

function wallFaces(buildings, pieces, made) {
  const walls = new Map();
  for (const b of buildings) if (b.detailed && ['heap', 'torn'].includes(b.fate.ring)) walls.set(b.id, sidesOf(b).map((side) => ({ ...side, stays: [], falls: [] })));
  for (const { kit } of made) {
    if (!kit.core.corners) continue;
    const geometry = kit.core.geometry();
    const [position, normal, piece] = ['position', 'normal', 'piece'].map((n) => geometry.getAttribute(n));
    const index = geometry.index.array;
    for (let t = 0; t < index.length; t += 3) {
      const own = pieces.list[piece.getX(index[t])];
      const fallsAway = own.kind === 'shard';
      if (!walls.has(own.building) || (!fallsAway && own.falls !== undefined)) continue;
      const corners = [index[t], index[t + 1], index[t + 2]];
      for (const wall of walls.get(own.building)) {
        const [nx, nz] = wall.n;
        if (normal.getX(corners[0]) * nx + normal.getZ(corners[0]) * nz < 0.9) continue;
        const flat = corners.map((i) => {
          const [x, y, z] = [position.getX(i) + own.at[0], position.getY(i) + own.at[1], position.getZ(i) + own.at[2]];
          const [dx, dz] = [x - wall.from[0], z - wall.from[1]];
          return [dx * wall.t[0] + dz * wall.t[1], y - wall.y, dx * nx + dz * nz];
        });
        if (flat.every(([, , w]) => w > -0.002 && w < 0.031)) wall[fallsAway ? 'falls' : 'stays'].push({ flat, at: own.falls });
      }
    }
  }
  return walls;
}

const holds = ({ flat: [a, b, c] }, u, v) => {
  const turn = (p, q) => (q[0] - p[0]) * (v - p[1]) - (q[1] - p[1]) * (u - p[0]);
  const [x, y, z] = [turn(a, b), turn(b, c), turn(c, a)];
  return (x >= 0 && y >= 0 && z >= 0) || (x <= 0 && y <= 0 && z <= 0);
};

describe('what is fixed to a wall', () => {
  const FIXED = ['glass', 'shutter', 'balcony', 'cooler', 'sign', 'awning'];
  let pieces;
  let walls;
  beforeAll(() => {
    pieces = createPieces();
    const buildings = createLayout();
    const { made, work } = writeBuildings(pieces, buildings, signs);
    for (const one of work) one();
    walls = wallFaces(buildings, pieces, made);
  }, 60000);

  it('never stays behind when the wall under it goes', () => {
    const behind = [];
    let checked = 0;
    for (const p of pieces.list) {
      if (!p.on || !FIXED.includes(p.kind) || !walls.has(p.building)) continue;
      const [side, u0, u1, v0, v1] = p.on;
      const { stays, falls } = walls.get(p.building)[side];
      const near = (face) => face.flat.some(([u]) => u > u0 - 4) && face.flat.some(([u]) => u < u1 + 4);
      const [kept, lost] = [stays.filter(near), falls.filter(near)];
      let first = Infinity;
      for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) {
        const [u, v] = [u0 + ((u1 - u0) * i) / 6, v0 + ((v1 - v0) * j) / 6];
        if (kept.some((face) => holds(face, u, v))) continue;
        for (const face of lost) if (face.at < first && holds(face, u, v)) first = face.at;
      }
      if (first === Infinity) continue;
      checked++;
      if (!(p.falls <= first + 0.05)) behind.push(`${p.kind} of house ${p.building}, side ${side}, at ${p.on.slice(1).map((x) => x.toFixed(2))}: falls ${p.falls}, its wall ${first.toFixed(3)}`);
    }
    expect(checked).toBeGreaterThan(1000);
    expect(behind.slice(0, 8), 'write it through tie() or unless() in damage/walls.js').toEqual([]);
  });
});
