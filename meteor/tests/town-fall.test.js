import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ROUNDED, hanging } from '../scripts/fall/hang.mjs';
import { overGround, posed, rotate } from '../scripts/fall/posed.mjs';
import { sceneOf } from '../scripts/fall/scene.mjs';
import { buildTown, lumpsOfTown } from '../scripts/fall/town.mjs';
import { buried } from '../scripts/fall/trim.mjs';
import { parkedCars } from '../src/cars/cars.js';
import { readFall } from '../src/damage/fall-file.js';
import { afterGround } from '../src/damage/rubble-mesh.js';
import { HIT } from '../src/ground/height.js';

const LOOK = 'See which with node scripts/clips.mjs --why, cure the cause in scripts/fall and bake again with npm run bake.';
// The run stops at 9 s; easing apart and setting down come after it.
const STILL_BY = 12;
const MOVED = 0.1;
const DEEP = 0.4;
// Less than the smallest depth that is counted as being inside something.
const SETTLED = 0.05;
// Light things on the outside of a house; a wall part, floor or block that rises as far was thrown by a fault of the run.
const WIND_BORNE = new Set(['pipe', 'railing', 'cable', 'trim', 'fittings', 'shutter', 'door', 'door frame', 'cloth', 'dish', 'sign', 'awning', 'glass', 'shopfront', 'cooler']);
// The blast itself throws a few solid things up to 6 m. In the bake of 2026-12-27 a cloth went 19 m up and a cooler 14.
const HIGHEST = 10;
const HIGHEST_LIGHT = 20;

// Ties share a rank, as many houses start in the same 1/120 s.
function ranks(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return values.map((v) => (sorted.indexOf(v) + sorted.lastIndexOf(v)) / 2);
}

function rankCorrelation(a, b) {
  const [p, q] = [ranks(a), ranks(b)];
  const mean = (a.length - 1) / 2;
  let both = 0, one = 0, two = 0;
  p.forEach((v, i) => {
    both += (v - mean) * (q[i] - mean);
    one += (v - mean) ** 2;
    two += (q[i] - mean) ** 2;
  });
  return both / Math.sqrt(one * two);
}

const named = (list) => list.slice(0, 8).map((body) => `${body.kind} ${body.id} of house ${body.house}`);

describe('the baked fall of the whole town, public/fall.bin', () => {
  let town, scene, fall, parts;

  beforeAll(() => {
    let file;
    try {
      file = readFileSync(new URL('../public/fall.bin', import.meta.url));
    } catch (error) {
      throw new Error('There is no public/fall.bin: make it with npm run bake.', { cause: error });
    }
    town = buildTown();
    scene = sceneOf(town, lumpsOfTown(town.buildings, town.chosen));
    fall = readFall(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), { pieces: town.pieces.list, ground: afterGround, cars: parkedCars(town.buildings) });
    parts = scene.bodies.filter((body) => body.kind !== 'block');
  }, 60000);

  const poseAt = (body, since) => fall.poseAt(body.id, since) ?? [...body.at, 0, 0, 0, 1];
  const off = (body, pose) => Math.hypot(pose[0] - body.at[0], pose[1] - body.at[1], pose[2] - body.at[2]);

  function startOf(list) {
    const starts = list.map((body) => {
      for (let step = 0; step <= 600; step++) if (off(body, poseAt(body, step / 120)) > MOVED) return step / 120;
      return Infinity;
    }).sort((a, b) => a - b);
    return starts[Math.ceil(starts.length / 10) - 1];
  }

  it('has a way for every part of every ruin that falls', () => {
    expect([...fall.houses].sort((a, b) => a - b), 'Not every ruin is in the file: bake the whole town with npm run bake, with no --house or --near.').toEqual(town.ruins.map((b) => b.id).sort((a, b) => a - b));
    // Glass with no frame has nothing to fall: it bursts.
    const falling = town.parts.filter((part) => part.kind !== 'glass');
    expect(falling.length).toBeGreaterThan(30000);
    expect(falling.filter((part) => !fall.bodies.has(part.id)).map((part) => part.id).slice(0, 8), LOOK).toEqual([]);
    const moves = (id) => {
      const row = fall.bodies.get(id);
      return row.count > 0 || (row.host != null && fall.bodies.get(row.host).count > 0);
    };
    const under = (body) => {
      const copy = { ...body };
      buried(copy, afterGround);
      return copy.sunk;
    };
    const still = parts.filter((body) => !moves(body.id));
    expect(named(still.filter((body) => !under(body) && !(body.host && under(body.host)))), LOOK).toEqual([]);
    expect(still.length, LOOK).toBeLessThan(100);
  });

  it('keeps everything at home until the front has reached it', () => {
    expect(scene.bodies.length).toBeGreaterThan(40000);
    const early = scene.bodies.filter((body) => [0, body.front / 2, body.front - 1 / 120].some((since) => {
      const pose = poseAt(body, Math.max(0, since));
      return off(body, pose) > 0.01 || Math.abs(pose[6]) < 0.9999;
    }));
    expect(named(early), LOOK).toEqual([]);
  });

  it('has everything still at the end', () => {
    const moving = scene.bodies.filter((body) => {
      const [was, later] = [poseAt(body, STILL_BY), poseAt(body, 60)];
      return was.some((v, k) => Math.abs(v - later[k]) > 0.001);
    });
    expect(named(moving), LOOK).toEqual([]);
  });

  it('starts the houses in the order of their distance from the hit', () => {
    const starts = town.chosen.map((b) => startOf(parts.filter((body) => body.house === b.id)));
    expect(starts.length).toBeGreaterThan(80);
    expect(starts.every(Number.isFinite), LOOK).toBe(true);
    expect(rankCorrelation(starts, town.chosen.map((b) => b.fate.arrival)), LOOK).toBeGreaterThan(0.9);
  });

  it('brings the half of a house toward the hit down first', () => {
    const late = town.chosen.filter((b) => {
      const range = (body) => Math.hypot(body.middle[0] - HIT.x, body.middle[2] - HIT.z);
      const mine = parts.filter((body) => body.house === b.id).sort((p, q) => range(p) - range(q));
      const half = mine.length >> 1;
      return !(startOf(mine.slice(0, half)) < startOf(mine.slice(half)));
    });
    expect(late.length / town.chosen.length, `Houses whose far half starts first or with the near one: ${late.map((b) => b.id).join(', ')}. ${LOOK}`).toBeLessThanOrEqual(0.1);
  });

  it('flings nothing high above where it was', () => {
    // By the middle of the shape, as the origin of a part can lie metres from it and swing high while the part does not.
    const rises = (body) => {
      const off = body.middle.map((v, k) => v - body.at[k]);
      const most = WIND_BORNE.has(body.kind) ? HIGHEST_LIGHT : HIGHEST;
      for (let step = 0; step <= STILL_BY * 10; step++) {
        const pose = poseAt(body, step / 10);
        if (pose[1] + rotate(pose.slice(3), off)[1] - body.middle[1] > most) return true;
      }
      return false;
    };
    const flung = scene.bodies.filter(rises);
    expect(named(flung), `${flung.length} parts rise over ${HIGHEST} m, or ${HIGHEST_LIGHT} m for light ones. ${LOOK}`).toEqual([]);
  });

  it('leaves nothing in the air at rest', () => {
    const ways = new Map(scene.bodies.map((body) => [body, [0, ...poseAt(body, 60)]]));
    const hung = hanging(scene, ways, { slack: ROUNDED }).map((one) => one.body);
    expect(named(hung), `${hung.length} bodies have nothing under them. ${LOOK}`).toEqual([]);
  });

  it('drives nothing deep into the ground', () => {
    const depth = (body, pose) => -overGround(posed(body.real, pose.slice(0, 3), pose.slice(3)), afterGround);
    // On a slope much of a house is in the ground from the start, and may stay as deep.
    const sunk = scene.bodies.filter((body) => {
      const rest = depth(body, poseAt(body, 60));
      return rest > DEEP && rest > depth(body, [...body.at, 0, 0, 0, 1]) + SETTLED;
    });
    expect(named(sunk), `${sunk.length} bodies were driven over ${DEEP * 100} cm into the ground. ${LOOK}`).toEqual([]);
  });
});
