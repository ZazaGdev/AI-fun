import { describe, expect, it } from 'vitest';
import { fileOf } from '../scripts/fall/keys.mjs';
import { rotate } from '../scripts/fall/posed.mjs';
import { BLOCK_ID, readFall } from '../src/damage/fall-file.js';

// Made-up ways and not a bake, which takes far longer than a test may.
const ground = () => 2;
const piece = { id: 0, building: 3, falls: 0.2, at: [100.25, 9.5, -150.125], box: [-1, -0.1, -0.2, 1, 0.1, 0.2] };
const lump = { row: 0, slab: false, index: 7, look: 1, size: [0.8, 0.3, 0.5], color: [0.5, 0.4, 0.3], paint: [0.2, 0.2, 0.2] };
const part = { id: 0, at: piece.at };
const block = { id: BLOCK_ID, at: [103, 2.4, -148], home: [0, Math.sin(0.5), 0, Math.cos(0.5)], front: 0.2, lump };
const houses = [3];

function wayOf([x, y, z], floor) {
  const way = [24, x, y, z, 0, 0, 0, 1];
  let at = [x, y, z], speed = [7, 3, -4], angle = 0;
  for (let step = 26; step <= 520; step += 2) {
    const flying = at[1] > floor;
    speed = flying ? [speed[0], speed[1] - 9.81 / 60, speed[2]] : speed.map((v, k) => (k === 1 ? 0 : v * 0.85));
    at = at.map((v, k) => v + speed[k] / 60);
    if (at[1] < floor) at[1] = floor;
    angle += flying ? 0.07 : 0;
    way.push(step, ...at, (Math.sin(angle / 2) * 2) / 3, (Math.sin(angle / 2) * -1) / 3, (Math.sin(angle / 2) * 2) / 3, Math.cos(angle / 2));
  }
  return way;
}

const ways = new Map([[part, wayOf(part.at, 2.1)], [block, wayOf(block.at, 2.1)]]);
const bytes = fileOf({ bodies: [block, part], ground }, ways, { houses, pieces: [piece], cars: [] });
const read = (pieces) => readFall(bytes.buffer, { pieces, ground, cars: [] });

const samplesOf = (body) => {
  const way = ways.get(body);
  return Array.from({ length: way.length / 8 }, (_, n) => way.slice(n * 8, n * 8 + 8));
};

describe('the file of the baked fall', () => {
  it('gives every sampled place and turn back, from few keys', () => {
    const fall = read([piece]);
    for (const body of [part, block]) {
      let far = 0, turned = 0;
      for (const [step, x, y, z, ...q] of samplesOf(body)) {
        const got = fall.poseAt(body.id, step / 120);
        far = Math.max(far, Math.hypot(got[0] - x, got[1] - y, got[2] - z));
        const dot = Math.abs(q.reduce((sum, v, k) => sum + v * got[3 + k], 0));
        turned = Math.max(turned, (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI);
      }
      // The most a part that flies may be left out by; a slow one is followed more closely.
      expect(far).toBeLessThan(0.036);
      expect(turned).toBeLessThan(3.6);
    }
    // A flight that gravity bends needs a key only where something happens to it.
    expect(fall.keys.length / 3).toBeLessThan(60);
    expect(fall.blocks[0]).toMatchObject({ index: 7, row: 0, slab: false });
  });

  it('keeps a thing at home until it is let go and still once it has come to rest', () => {
    const fall = read([piece]);
    for (const body of [part, block]) {
      for (const since of [-1, 0, 0.19]) expect(fall.poseAt(body.id, since)).toEqual([...body.at.map((v) => expect.closeTo(v, 4)), 0, 0, 0, 1]);
      const rest = fall.poseAt(body.id, 600 / 120);
      expect(fall.poseAt(body.id, 500)).toEqual(rest);
      const last = samplesOf(body).at(-1);
      expect(Math.hypot(rest[0] - last[1], rest[1] - last[2], rest[2] - last[3])).toBeLessThan(0.005);
    }
  });

  it('carries a rider by its host\'s place and turn until it comes off, and by its own keys from then on', () => {
    const wall = { id: 0, at: piece.at };
    const frame = { id: 1, at: [100.75, 9.8, -150.025], host: wall };
    const sign = { id: 2, at: [99.75, 9.2, -150.025], host: wall };
    const town = [wall, frame, sign].map(({ id, at }) => ({ ...piece, id, at }));
    const onWall = (body, [x, y, z, ...q]) => {
      const off = rotate(q, body.at.map((v, k) => v - wall.at[k]));
      return [x + off[0], y + off[1], z + off[2], ...q];
    };
    const flown = wayOf(wall.at, 2.1);
    const samples = Array.from({ length: flown.length / 8 }, (_, n) => flown.slice(n * 8, n * 8 + 8));
    const comesOff = samples[20][0];
    const ridingOf = (body) => samples.flatMap(([step, ...pose]) => [step, ...onWall(body, pose)]);
    const leaving = samples.flatMap(([step, ...pose]) => {
      const [x, y, z, ...q] = onWall(sign, pose);
      const gone = Math.max(0, step - comesOff) / 120;
      return [step, x - 2 * gone, y, z + 3 * gone, ...q];
    });
    const ridden = new Map([[wall, flown], [frame, ridingOf(frame)], [sign, leaving]]);
    const file = fileOf({ bodies: [wall, frame, sign], ground }, ridden, { houses, pieces: town, cars: [] });
    const fall = readFall(file.buffer, { pieces: town, ground, cars: [] });

    const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let step = 0; step <= 540; step += 3) {
      const since = step / 120;
      const host = fall.poseAt(wall.id, since);
      for (const body of step <= comesOff ? [frame, sign] : [frame]) {
        const want = onWall(body, host);
        fall.poseAt(body.id, since).forEach((v, k) => expect(v).toBeCloseTo(want[k], 4));
      }
    }
    for (let n = 20; n < samples.length; n++) {
      const [step, ...pose] = leaving.slice(n * 8, n * 8 + 8);
      expect(apart(fall.poseAt(sign.id, step / 120), pose)).toBeLessThan(0.036);
    }
    expect(apart(fall.poseAt(sign.id, 540 / 120), onWall(sign, fall.poseAt(wall.id, 540 / 120)))).toBeGreaterThan(5);
  });

  it('is refused for a town that has changed, saying how to make it again', () => {
    const moved = { ...piece, at: [piece.at[0] + 0.5, piece.at[1], piece.at[2]] };
    expect(() => read([moved])).toThrow(/npm run bake/);
  });
});
