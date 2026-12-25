import { beforeAll, describe, expect, it } from 'vitest';
import { writeBuildings } from '../src/city/city.js';
import { createLayout } from '../src/city/layout.js';
import { createPieces } from '../src/city/pieces.js';
import { CHURCH_ID, writeChurch } from '../src/city/church.js';
import { writePier } from '../src/city/pier.js';
import { writeSquare } from '../src/city/square.js';
import { propPlaces } from '../src/city/street.js';
import { cityHeight, walkHeight } from '../src/ground/height.js';

const signs = { names: ['shop'], posters: Array(8).fill(0), corners: () => Array(4).fill([0, 0, 0, 0]) };

function measure(pieces, writers, visit = () => {}) {
  const found = { triangles: 0, flat: 0, inward: [], broken: [], mixed: [] };
  for (const [part, writer] of writers) {
    if (!writer.corners) continue;
    const geometry = writer.geometry();
    const [position, normal, piece] = ['position', 'normal', 'piece'].map((n) => geometry.getAttribute(n));
    const index = geometry.index.array;
    const facing = Array.from({ length: position.count }, (_, i) => [normal.getX(i), normal.getY(i), normal.getZ(i)]);
    const place = Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)].map((v, k) => v + pieces.list[piece.getX(i)].at[k]));
    for (let i = 0; i < position.count; i++) {
      visit(place[i], pieces.list[piece.getX(i)]);
      // A normal that was not a number is stored as zero in bytes, so its length tells.
      if (!place[i].every(Number.isFinite) || Math.hypot(...facing[i]) < 0.9) found.broken.push(`${part} corner ${i} of a ${pieces.list[piece.getX(i)].kind} at ${place[i].map((v) => v.toFixed(3))}, normal ${facing[i].map((v) => v.toFixed(2))}`);
    }
    for (let t = 0; t < index.length; t += 3) {
      const corners = [index[t], index[t + 1], index[t + 2]];
      const [a, b, c] = corners.map((i) => place[i]);
      const [p, q] = [b, c].map((v) => v.map((w, k) => w - a[k]));
      const cross = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      found.triangles++;
      const size = Math.hypot(...cross);
      if (!(size > 1e-6)) {
        found.flat++;
        continue;
      }
      if (new Set(corners.map((i) => piece.getX(i))).size > 1) found.mixed.push(`${part} triangle ${t / 3}`);
      const out = corners.reduce((sum, i) => sum + facing[i].reduce((s, v, k) => s + v * cross[k], 0), 0) / size;
      if (out <= 0) found.inward.push(`${part} triangle ${t / 3} of a ${pieces.list[piece.getX(corners[0])].kind} near ${a.map((v) => v.toFixed(1))}`);
    }
  }
  return found;
}

describe('the written buildings', () => {
  let found;
  beforeAll(() => {
    const pieces = createPieces();
    const { made, work } = writeBuildings(pieces, createLayout(), signs);
    for (const one of work) one();
    found = measure(pieces, made.flatMap(({ kit }) => ['core', 'trim', 'glass', 'clear', 'printed'].map((part) => [part, kit[part]])));
  }, 60000);

  it('holds no value that is not a number', () => {
    expect(found.triangles).toBeGreaterThan(100000);
    expect(found.broken.slice(0, 8)).toEqual([]);
  });

  it('turns every triangle outward', () => {
    expect(found.inward.length, found.inward.slice(0, 8).join('\n')).toBe(0);
  });

  it('keeps each triangle on one piece, and few without area', () => {
    expect(found.mixed.slice(0, 8)).toEqual([]);
    // The poles of dishes and tanks and their sharp edges are made of triangles without area.
    expect(found.flat / found.triangles).toBeLessThan(0.01);
  });
});

describe('the church, the square and the pier', () => {
  let found;
  const church = { below: [], strangers: [] };
  const lowest = new Map();
  let things;
  beforeAll(() => {
    const pieces = createPieces();
    const boats = propPlaces(createLayout()).filter((p) => p.afloat !== undefined);
    const [one, two, three] = [writeChurch(pieces), writeSquare(pieces), writePier(pieces, boats)];
    found = measure(pieces, [['square', two.writer], ['pool', two.water], ['jets', two.jets], ['pier', three.writer], ['beacon', three.beacon]], ([x, y, z], piece) => {
      lowest.set(piece.id, Math.min(lowest.get(piece.id) ?? Infinity, y - walkHeight(x, z)));
    });
    const stone = measure(pieces, [['church', one.writer]], ([x, y, z], piece) => {
      if (y < cityHeight(x) - 0.05) church.below.push(`${piece.kind} at ${x.toFixed(1)}, ${y.toFixed(2)}, ${z.toFixed(1)}`);
      if (piece.building !== CHURCH_ID) church.strangers.push(piece.kind);
    });
    for (const key of ['triangles', 'flat']) found[key] += stone[key];
    for (const key of ['inward', 'broken', 'mixed']) found[key].push(...stone[key]);
    things = [...two.things, ...three.things];
  }, 60000);

  it('holds no value that is not a number and turns every triangle outward', () => {
    expect(found.broken.slice(0, 8)).toEqual([]);
    expect(found.mixed.slice(0, 8)).toEqual([]);
    expect(found.inward.length, found.inward.slice(0, 8).join('\n')).toBe(0);
  });

  it('keeps the whole church above its ground and on pieces of its own', () => {
    expect(church.below.slice(0, 8), 'start the wall at cityHeight(x), see ground() in masonry.js').toEqual([]);
    expect(church.strangers.slice(0, 8), 'call piece() before drawing a church part').toEqual([]);
  });

  it('stands every structure on the ground or the pier', () => {
    for (const { name, ids } of things) {
      const foot = Math.min(...ids.map((id) => lowest.get(id) ?? Infinity));
      expect(foot, `${name} floats: take its lowest part down to walkHeight`).toBeLessThan(0.05);
      if (name !== 'pier') expect(foot, `${name} is sunk into the ground`).toBeGreaterThan(-0.7);
    }
  });
});
