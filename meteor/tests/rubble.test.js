import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { surfaceAt } from '../src/blast/crater.js';
import { createLayout } from '../src/city/layout.js';
import { PIECE, lumpsOf } from '../src/damage/debris.js';
import { fateOf } from '../src/damage/fate.js';
import { rubbleData } from '../src/damage/rubble-mesh.js';
import { PITCH, SPILL, createRubble, isRuin, mostFor, rubbleOf } from '../src/damage/rubble.js';
import { cornersOf, turned } from '../src/damage/shapes.js';

const ground = (x, z) => surfaceAt(x, z, 60);
const town = () => {
  const buildings = createLayout();
  for (const b of buildings) b.fate = fateOf(b, buildings);
  return buildings;
};
const buildings = town();
const rubble = createRubble(buildings, ground);
const { x0, z0, nx, nz, high, houses } = rubble;
const at = (k) => [x0 + (k % nx) * PITCH, z0 + Math.floor(k / nx) * PITCH];

const standsBetween = (a, b) => buildings.some((o) => [[0, o.x0], [0, o.x1], [1, o.z0], [1, o.z1]].some(([axis, line]) => {
  const [p, q] = [a[axis * 1], b[axis * 1]];
  if ((p - line) * (q - line) > 0 || p === q) return false;
  const [low, up] = axis ? [o.x0, o.x1] : [o.z0, o.z1];
  const along = (a[1 - axis] + b[1 - axis]) / 2;
  if (along < low - PITCH / 2 || along > up + PITCH / 2) return false;
  const inward = line === (axis ? o.z0 : o.x0) ? 0.1 : -0.1;
  const s = Math.min(up, Math.max(low, along));
  return (!isRuin(o) ? o.height : axis ? o.fate.standsTo(s, line + inward) : o.fate.standsTo(line + inward, s)) > 1;
}));

describe('the height of the rubble', () => {
  it('is never negative nor above the most of its house', () => {
    const wrong = [];
    let most = 0;
    for (let k = 0; k < high.length; k++) {
      if (!high[k]) continue;
      const b = houses[rubble.owner[k]];
      most = Math.max(most, high[k]);
      if (!(high[k] > 0 && high[k] <= mostFor(b, b.fate.ring) + 1e-4)) wrong.push(`${high[k]} at ${at(k)}`);
    }
    expect(wrong.slice(0, 6), 'see of() in damage/rubble.js, which cuts at mostFor').toEqual([]);
    expect(most).toBeGreaterThan(2);
  });

  it('rises no steeper than rubble lies, where no wall stands between', () => {
    const wrong = [];
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (high[k] < 0.01) continue;
      const here = rubble.node(i, j);
      for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        // The nodes moved into a wall have left the regular lattice. The tests beside a standing wall look at them.
        if (rubble.cut[k] || rubble.cut[(j + c) * nx + i + a]) continue;
        const slope = (here - rubble.node(i + a, j + c)) / (PITCH * Math.hypot(a, c));
        if (slope > 0.95 && !standsBetween(at(k), at((j + c) * nx + i + a))) wrong.push(`${slope.toFixed(2)} at ${at(k)} towards ${a}, ${c}`);
      }
    }
    expect(wrong.slice(0, 6), `${wrong.length} places too steep: see holdSlope in damage/rubble.js`).toEqual([]);
  });

  it('holds of each house about what it came down with', () => {
    const wrong = [];
    let seen = 0;
    for (const b of houses) {
      const { aim } = rubbleOf(b, b.fate);
      // Under this the walls still stand and there is next to nothing to lie.
      if (aim < 12) continue;
      seen++;
      const alone = createRubble([b], ground);
      const got = alone.high.reduce((sum, h) => sum + h, 0) * PITCH * PITCH;
      if (!(got >= 0.5 * aim && got <= 1.3 * aim)) wrong.push(`house ${b.id} (${b.fate.ring}): ${got.toFixed(0)} m3 of ${aim.toFixed(0)}`);
    }
    expect(wrong, 'spread the foot in coarse() of damage/rubble.js, do not raise the top').toEqual([]);
    expect(seen).toBeGreaterThan(60);
  });

  it('lies nowhere further than its spill from a house', () => {
    const wrong = [];
    for (let k = 0; k < high.length; k++) {
      if (!high[k]) continue;
      const [x, z] = at(k);
      if (!houses.some((b) => x >= b.x0 - SPILL && x <= b.x1 + SPILL && z >= b.z0 - SPILL && z <= b.z1 + SPILL)) wrong.push(`${x}, ${z}`);
    }
    expect(wrong.slice(0, 6)).toEqual([]);
  });
});

describe('the pieces on the rubble', () => {
  const all = houses.flatMap((_, i) => lumpsOf(rubble, i, rubble, [0.4, 0.35, 0.3]));

  it('all lie on it: none hovers and none is buried whole', () => {
    const [hovering, buried] = [[], []];
    for (const lump of all) {
      const points = cornersOf(lump);
      const lowest = points.reduce((a, p) => (p[1] < a[1] ? p : a));
      if (!(lowest[1] < rubble.top(lowest[0], lowest[2]))) hovering.push(`${lump.shape} at ${lump.at}`);
      if (!points.some((p) => p[1] > rubble.top(p[0], p[2]))) buried.push(`${lump.shape} at ${lump.at}`);
    }
    expect(hovering.slice(0, 5), `${hovering.length} of ${all.length} hover: see settle() in damage/debris.js`).toEqual([]);
    expect(buried.slice(0, 5), `${buried.length} of ${all.length} are buried: see settle() in damage/debris.js`).toEqual([]);
    expect(all.length).toBeGreaterThan(30000);
  });

  const long = all.filter((lump) => lump.shape === 'board' && Math.max(...lump.size) > 1);
  const steeper = (degrees) => long.filter((lump) => Math.abs(turned(lump.turn, [1, 0, 0])[1]) > Math.sin((degrees * Math.PI) / 180));

  it('lets long boards lie: at most one in ten steeper than 30 degrees', () => {
    expect(long.length).toBeGreaterThan(1000);
    expect(steeper(30).length / long.length, 'too many boards stand: see lowered() in damage/debris.js').toBeLessThanOrEqual(0.1);
  });

  it('lets no long board stand steeper than 50 degrees', () => {
    expect(steeper(50).slice(0, 5).map((lump) => lump.at), `${steeper(50).length} boards stand: see lowered() in damage/debris.js`).toEqual([]);
  });

  it.each(['grit', 'block'])('has many small and few large pieces of %s', (name) => {
    const of = all.filter((lump) => lump.kind === name);
    expect(of.length).toBeGreaterThan(500);
    PIECE[name].size.forEach(([least, most], side) => {
      const sizes = of.map((lump) => lump.size[side]).sort((a, b) => a - b);
      expect((sizes[sizes.length >> 1] - least) / (most - least), `side ${side}: raise SKEW in damage/debris.js`).toBeLessThan(0.45);
    });
  });

  it('come out the same a second time', () => {
    const second = createRubble(town(), ground);
    expect(Buffer.from(second.high.buffer).equals(Buffer.from(high.buffer)), 'a random number in damage/rubble.js has no seed').toBe(true);
    const again = second.houses.flatMap((_, i) => lumpsOf(second, i, second, [0.4, 0.35, 0.3]));
    expect(again).toEqual(all);
  });
});

describe('the rubble beside a standing wall', () => {
  const all = houses.flatMap((_, i) => lumpsOf(rubble, i, rubble, [0.4, 0.35, 0.3]));
  // In an alley narrower than the lattice is fine the far side of one wall is the inside of the next.
  const inAnother = (b, x, z) => buildings.some((o) => o !== b && x > o.x0 - 1 && x < o.x1 + 1 && z > o.z0 - 1 && z < o.z1 + 1);
  const spots = buildings.flatMap((b) => [[0, b.x0, 1], [0, b.x1, -1], [1, b.z0, 1], [1, b.z1, -1]].flatMap(([axis, line, inward]) => {
    const [low, up] = axis ? [b.x0, b.x1] : [b.z0, b.z1];
    const found = [];
    for (let along = low + 0.05; along < up; along += 0.2) {
      const stands = !isRuin(b) ? b.height : axis ? b.fate.standsTo(along, line + 0.1 * inward) : b.fate.standsTo(line + 0.1 * inward, along);
      if (stands <= 1) continue;
      let outside = 0;
      const [u0, v0] = axis ? [z0, x0] : [x0, z0];
      for (let u = Math.floor((line - u0) / PITCH) - 2; u <= Math.floor((line - u0) / PITCH) + 3; u++) {
        if ((u0 + u * PITCH - line) * inward > 0.05 || Math.abs(u0 + u * PITCH - line) > 1.3) continue;
        for (let v = Math.ceil((along - 1.3 - v0) / PITCH); v <= Math.floor((along + 1.3 - v0) / PITCH); v++) {
          const i = axis ? v : u, j = axis ? u : v;
          if (i >= 0 && j >= 0 && i < nx && j < nz) outside = Math.max(outside, high[j * nx + i]);
        }
      }
      found.push({ b, axis, line, inward, along, outside });
    }
    return found;
  }));

  it('does not come through the face of the wall', () => {
    const wrong = [];
    let looked = 0;
    for (const { b, axis, line, inward, along, outside } of spots) {
      for (const off of [0.05, 0.3]) {
        const [x, z] = axis ? [along, line - off * inward] : [line - off * inward, along];
        if (inAnother(b, x, z)) continue;
        looked++;
        const lies = rubble.heightAt(x, z);
        if (lies > outside + 0.02) wrong.push(`${lies.toFixed(2)} over ${outside.toFixed(2)} at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      }
    }
    expect(looked).toBeGreaterThan(5000);
    expect(wrong.slice(0, 6), `${wrong.length} of ${looked} places have a bank outside a wall: see damage/bend.js`).toEqual([]);
  });

  it('has no piece standing on a bank that is not there', () => {
    const wrong = [];
    let looked = 0;
    for (const { b, axis, line, inward, along, outside } of spots) {
      for (const lump of all) {
        const off = (line - lump.at[axis ? 2 : 0]) * inward;
        if (off < 0 || off > 0.5 || Math.abs(lump.at[axis ? 0 : 2] - along) > 0.1 || inAnother(b, lump.at[0], lump.at[2])) continue;
        // One that reaches back over the wall may rest on the heap behind it.
        if (cornersOf(lump).some((p) => (line - p[axis ? 2 : 0]) * inward < 0)) continue;
        looked++;
        const up = lump.at[1] - rubble.ground(lump.at[0], lump.at[2]);
        if (up > outside + Math.max(...lump.size) / 2 + 0.1) wrong.push(`${lump.shape} ${up.toFixed(2)} up over ${outside.toFixed(2)} at ${lump.at}`);
      }
    }
    expect(looked).toBeGreaterThan(500);
    expect(wrong.slice(0, 6), `${wrong.length} of ${looked} pieces stand high outside a wall: see damage/bend.js`).toEqual([]);
  });

  it('is drawn where the pieces and the eye take it to be', () => {
    const wrong = [];
    let turnedOver = 0;
    for (const { position, index } of rubbleData(buildings).skin) {
      for (let n = 0; n < index.length; n += 3) {
        const [a, b, c] = [0, 1, 2].map((m) => position.subarray(index[n + m] * 3, index[n + m] * 3 + 3));
        // Wound so that the face looks up, which in x and z is this sign.
        if (!((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0)) turnedOver++;
        const [x, y, z] = [0, 1, 2].map((m) => 0.5 * a[m] + 0.3 * b[m] + 0.2 * c[m]);
        // Where nothing lies the skin is put under the ground.
        const off = rubble.top(x, z) - y;
        if (off < -0.01 || off > 0.08) wrong.push(`${off.toFixed(2)} at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      }
    }
    expect(turnedOver, 'a node is moved past its neighbour: see sound() in damage/bend.js').toBe(0);
    expect(wrong.slice(0, 6), `${wrong.length} triangles are drawn off the height that top() reads`).toEqual([]);
  });
});

describe('what the rubble costs', () => {
  it('is at most 40 draws', () => {
    const { skin, blocks } = rubbleData(buildings);
    expect(skin.length + blocks.length, 'make BLOCK in damage/rubble-mesh.js wider').toBeLessThanOrEqual(40);
  });

  it('is at most 40000 pieces', () => {
    expect(rubbleData(buildings).count, 'fewer nests or pieces alone in damage/debris.js').toBeLessThanOrEqual(40000);
  });

  it('loads at most 700 KB of pictures', () => {
    const bytes = ['kind', 'slope', 'height'].reduce((sum, name) => sum + statSync(new URL(`../public/textures/debris_${name}.avif`, import.meta.url)).size, 0);
    expect(bytes, 'raise the crf numbers in scripts/bake-debris.mjs and run it again').toBeLessThanOrEqual(700 * 1024);
  });
});
