import { beforeAll, describe, expect, it } from 'vitest';
import R from '@dimforge/rapier3d-compat';
import { createBodies } from '../src/damage/bodies.js';
import { STRENGTH, breaks, createHouse, loadOn, strengthOf } from '../src/damage/breaking.js';
import { waterForce } from '../src/damage/float.js';
import { createLayout } from '../src/city/layout.js';
import { cityHeight, groundHeight } from '../src/ground/height.js';
import { copyFor } from '../src/water/copies.js';
import { heldBy, spun, times } from '../src/damage/parts.js';

beforeAll(() => R.init());

const pool = (level, u = 0) => (x, z) => {
  const depth = level - groundHeight(x, z);
  return depth > 0.02 ? { level, depth, u, w: 0, sx: 0, sz: 0 } : null;
};

describe('pieces on a body', () => {
  it('are drawn where they stood, also when the body stands turned', () => {
    const turn = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
    const stood = { 1: { at: [4, 1, 2], turn }, 2: { at: [4, 2, 3], turn: [0, 0, 0, 1] } };
    const body = { at: stood[1].at, turn };
    for (const held of heldBy(body.at, body.turn, [{ id: 1 }, { id: 2 }], (id) => stood[id])) {
      const at = spun(body.turn, held.by).map((v, k) => v + body.at[k]);
      at.forEach((v, k) => expect(v).toBeCloseTo(stood[held.id].at[k], 9));
      times(body.turn, held.turn).forEach((v, k) => expect(v).toBeCloseTo(stood[held.id].turn[k], 9));
    }
  });
});

describe('what breaks', () => {
  const surge = { level: 8, depth: 4, u: -6, w: 0 };
  it('breaks weak parts before strong ones, and nothing that the water has not reached', () => {
    const load = loadOn(surge, 4);
    expect(load).toBeCloseTo(144, 5);
    expect(loadOn(surge, 9)).toBe(0);
    expect(loadOn(null, 0)).toBe(0);
    for (const kind of ['awning', 'glass', 'door', 'infill']) expect(breaks(kind, 7, load)).toBe(true);
    expect(breaks('frame', 7, load)).toBe(false);
    expect(STRENGTH.glass).toBeLessThan(STRENGTH.infill);
    expect(strengthOf('glass', 5)).toBe(strengthOf('glass', 5));
    expect(strengthOf('glass', 5)).not.toBe(strengthOf('glass', 6));
  });

  it('takes a timber house after a while and a concrete block never', () => {
    const [timber, block] = [createHouse({ id: 3, family: 'timber' }), createHouse({ id: 3, family: 'block' })];
    let steps = 0;
    while (!timber.push(60) && steps < 6000) steps++;
    expect(steps).toBeGreaterThan(10);
    expect(steps).toBeLessThan(1500);
    for (let k = 0; k < 6000; k++) expect(block.push(200)).toBe(false);
  });
});

describe('bodies in water', () => {
  it('lifts a box by exactly the water it pushes away', () => {
    const box = { at: [0, 0, 0], turn: [0, 0, 0, 1], speed: [0, 0, 0], spin: [0, 0, 0], size: [2, 1, 3], mass: 2400, full: 1 };
    const got = waterForce(box, () => ({ level: -0.1, depth: 5, u: 0, w: 0 }), new Float64Array(6));
    expect(got[1]).toBeCloseTo(1000 * 9.81 * 2 * 3 * 0.4, 0);
    expect(Math.abs(got[3]) + Math.abs(got[5])).toBeLessThan(1e-6);
  });

  it('settles a wooden box at the exact draught', () => {
    const [x, level] = [-100, 1];
    const bodies = createBodies(R, { buildings: [], water: pool(level), cell: 8 });
    const box = bodies.add({ kind: 'beam', id: 1, at: [x, 1.4, 0], size: [2, 1, 2], mass: 2400 });
    for (let k = 0; k < 900; k++) bodies.step(k / 60);
    expect(level - (box.at[1] - 0.5)).toBeCloseTo(0.6, 1);
  });

  it('floats a hollow pipe low in the water and does not spin it in the air', () => {
    const bodies = createBodies(R, { buildings: [], water: pool(1), cell: 8 });
    const tilt = [0, 0, Math.sin(0.6), Math.cos(0.6)];
    const pipe = bodies.add({ kind: 'beam', id: 2, at: [-100, 1.1, 0], size: [0.1, 2.9, 0.3], mass: 12, turn: [0, 0, Math.SQRT1_2, Math.SQRT1_2] });
    const thrown = bodies.add({ kind: 'beam', id: 3, at: [-90, 12, 0], size: [0.1, 2.9, 0.3], mass: 12, turn: tilt });
    for (let k = 0; k < 40; k++) bodies.step(k / 60);
    expect(Math.hypot(...thrown.spin)).toBeLessThan(0.01);
    for (let k = 40; k < 900; k++) bodies.step(k / 60);
    expect(pipe.wet).toBeGreaterThan(0.25);
    expect(Math.hypot(...pipe.spin)).toBeLessThan(0.6);
  });

  it('floats a car in half a metre to a metre of water, lets it sink to the windows, and drops nothing out of the world', () => {
    const [x, z] = [150, 0];
    const y = cityHeight(x) - 0.15;
    const bodies = createBodies(R, { buildings: createLayout(), water: pool(y + 2.2, 1), cell: 2 });
    const cars = Array.from({ length: 6 }, (_, k) => bodies.add({ kind: 'car', id: 40 + k, at: [x + k * 5, y + 0.6 + k * 0.066, z], size: [1.75, 1.45, 4.2], mass: 1150, asleep: true }));
    for (let k = 0; k < 240; k++) bodies.step(k / 60);
    const high = cars[0].at[1] - cityHeight(cars[0].at[0]);
    expect(high).toBeGreaterThan(1.2);
    for (let k = 0; k < 3600; k++) bodies.step(4 + k / 60);
    for (const car of cars) {
      expect(car.at.every(Number.isFinite)).toBe(true);
      expect(car.at[1]).toBeGreaterThan(groundHeight(car.at[0], car.at[2]) - 0.2);
      expect(Math.hypot(...car.speed)).toBeLessThan(6);
    }
    expect(Math.min(...cars.map((c) => c.at[1] - cityHeight(c.at[0])))).toBeLessThan(high - 0.3);
  });

  it('takes nothing away from a body when a shell is dropped a second time', () => {
    const buildings = createLayout();
    const hall = buildings.find((b) => b.hall);
    const bodies = createBodies(R, { buildings, water: () => null, cell: 8 });
    bodies.openHall(hall.id);
    const box = bodies.add({ kind: 'furniture', id: 5, at: [-100, 6, 0], size: [1, 1, 1], mass: 40 });
    bodies.dropShell(hall.id);
    bodies.step(0);
    expect(box.body.numColliders()).toBe(1);
    expect(box.body.mass()).toBeCloseTo(40, 3);
    expect(box.speed[1]).toBeLessThan(-0.1);
  });

  it('works with a copy of the water that is always six or seven steps old', () => {
    for (let step = 6; step < 60; step++) expect([6, 7]).toContain(step - copyFor(step));
    expect(copyFor(5)).toBe(null);
  });
});
