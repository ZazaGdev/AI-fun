import { beforeAll, describe, expect, it } from 'vitest';
import R from '@dimforge/rapier3d-compat';
import { createBodies } from '../src/damage/bodies.js';
import { STRENGTH, breaks, createHouse, loadOn, strengthOf } from '../src/damage/breaking.js';
import { waterForce } from '../src/damage/float.js';
import { createLayout } from '../src/city/layout.js';
import { cityHeight, groundHeight } from '../src/ground/height.js';
import { copyFor } from '../src/water/copies.js';
import { churnOf } from '../src/damage/stir.js';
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

  it('shoves a car along on its wheels when a front hits it from the side, and does not tip it over', () => {
    const x = 100;
    let time = 0;
    const front = (px, pz) => {
      const depth = Math.min(4.5, Math.max(0, (x + 16 * (time - 0.5) - px) * 1.2));
      return depth > 0.02 ? { level: groundHeight(px, pz) + depth, depth, u: 16, w: 0, sx: 0, sz: 0 } : null;
    };
    for (const yaw of [0, 0.8, Math.PI / 2]) {
      time = 0;
      const bodies = createBodies(R, { buildings: [], water: front, cell: 2 });
      const car = bodies.add({ kind: 'car', id: 41, at: [x, groundHeight(x, 0) + 0.73, 0], turn: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], size: [1.75, 1.45, 4.2], mass: 1150, asleep: true });
      let tilt = 0;
      for (; time < 4; time += 1 / 60) { bodies.step(time); tilt = Math.max(tilt, Math.acos(1 - 2 * (car.turn[0] ** 2 + car.turn[2] ** 2)) * 57.3); }
      expect(car.at[0]).toBeGreaterThan(x + 15);
      expect(tilt).toBeLessThan(50);
    }
  });

  it('does not carry a car up on water that shoots up at a wall', () => {
    const [x, ground] = [100, groundHeight(100, 0)];
    const jet = (px, pz) => { const depth = Math.abs(px - x) < 3 ? 13 : 3; return { level: ground + depth, depth, u: 0, w: 0, sx: 0, sz: 0, pz }; };
    const bodies = createBodies(R, { buildings: [], water: jet, cell: 2 });
    const car = bodies.add({ kind: 'car', id: 41, at: [x, ground + 0.73, 0], size: [1.75, 1.45, 4.2], mass: 1150, asleep: true });
    for (let k = 0; k < 360; k++) bodies.step(k / 60);
    expect(car.at[1] - ground).toBeLessThan(6);
    expect(car.at[1] - ground).toBeGreaterThan(2);
  });

  it('does not shoot a parasol off a palm that a boat presses it against', () => {
    const [x, y] = [100, groundHeight(100, 0)];
    const flood = () => ({ level: y + 3.6, depth: 3.6, u: 12, w: 0, sx: 0, sz: 0 });
    let fastest = 0;
    for (let k = 0; k < 24; k++) {
      const bodies = createBodies(R, { buildings: [], fixed: [{ id: 9, at: [x, y + 4, 0], size: [0.3, 8, 0.3] }], water: flood, cell: 2 });
      bodies.add({ kind: 'parasol', id: 5, at: [x + 0.7, y + 2.5, 0.27], turn: [-0.7, 0.7, -0.12, -0.13], size: [2.3, 2.4, 2.3], mass: 7 });
      const yaw = (k % 6) * 0.5;
      bodies.add({ kind: 'fishingBoat', id: 6, at: [x - 9, y + 3.2, -2.4 + Math.floor(k / 6) * 1.2], turn: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], size: [2.6, 3, 7.6], mass: 3600, speed: [11, 0, 0] });
      for (let n = 0; n < 150; n++) bodies.step(n / 60);
      fastest = Math.max(fastest, bodies.strain.fastest);
    }
    expect(fastest).toBeLessThan(20);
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

  it('makes hardly any foam around light things, or rows of parasols become white rectangles in the flood', () => {
    for (const pace of [3, 17]) for (const mass of [7, 9]) expect(churnOf(mass, pace)).toBeLessThan(0.08);
    expect(churnOf(1200, 5)).toBe(1);
    expect(churnOf(1200, 0.6)).toBeCloseTo(0.2, 5);
  });

  it('works with a copy of the water that is always six or seven steps old', () => {
    for (let step = 6; step < 60; step++) expect([6, 7]).toContain(step - copyFor(step));
    expect(copyFor(5)).toBe(null);
  });
});
