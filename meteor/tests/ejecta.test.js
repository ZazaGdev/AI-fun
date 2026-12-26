import { describe, expect, it } from 'vitest';
import { surfaceAt } from '../src/blast/crater.js';
import { THROWN, cornerAt, flightAt, wallsOf } from '../src/blast/thrown.js';
import { EJECTA, clodGeometry, ejectaGeometry, ejectaGround } from '../src/city/ejecta.js';
import { farHouses } from '../src/city/far.js';
import { createLayout, inside } from '../src/city/layout.js';
import { MOST_TRIANGLES, craterGeometry } from '../src/ground/crater-mesh.js';
import { HIT } from '../src/ground/height.js';

const buildings = createLayout();
const geometry = ejectaGeometry(buildings);
const { pieces } = geometry.userData;
const position = geometry.getAttribute('position');
const corners = ({ from, to }) => Array.from({ length: to - from }, (_, k) => [position.getX(from + k), position.getY(from + k), position.getZ(from + k)]);

describe('the thrown slabs and stones', () => {
  it('stay under their triangle limits, the patch too', () => {
    expect(position.count / 3, 'lower EJECTA or draw more stones coarse in ejecta.js').toBeLessThanOrEqual(EJECTA.most);
    expect(craterGeometry().index.count / 3, 'widen SPACINGS in crater-mesh.js').toBeLessThanOrEqual(MOST_TRIANGLES);
  });

  it('are as many as planned', () => {
    const count = (kind) => pieces.filter((one) => one.kind === kind).length;
    expect([count('slab'), count('stone'), count('block')]).toEqual([EJECTA.slabs, EJECTA.stones, EJECTA.blocks]);
    for (const { kind, x, z } of pieces) if (kind === 'stone') {
      expect(Math.hypot(x - HIT.x, z - HIT.z)).toBeGreaterThanOrEqual(EJECTA.from);
      expect(Math.hypot(x - HIT.x, z - HIT.z)).toBeLessThanOrEqual(EJECTA.to);
    }
  });

  it('lie in no house', () => {
    const within = pieces.filter((one) => corners(one).some(([x, , z]) => buildings.some((b) => inside(b, x, z))));
    expect(within.length, 'give free() in ejecta.js more room for what reaches into a house').toBe(0);
  });

  it('reach far along a few rays, the fewest toward the sea, on free ground', () => {
    const rays = pieces.filter((one) => one.kind === 'ray');
    expect(rays.length, 'RAYS in ejecta.js').toBeGreaterThanOrEqual(36);
    const off = rays.map(({ x, z }) => Math.hypot(x - HIT.x, z - HIT.z));
    expect(Math.min(...off)).toBeGreaterThan(EJECTA.to - 10);
    expect(Math.max(...off)).toBeGreaterThan(250);
    expect(Math.max(...off)).toBeLessThanOrEqual(EJECTA.rays);
    const toSea = rays.filter(({ x }) => x < HIT.x).length;
    expect(toSea, 'give the ray toward the sea (-x) fewest pieces in RAYS').toBeLessThan(rays.length / 4);
    const far = farHouses();
    expect(rays.filter((one) => corners(one).some(([x, , z]) => far.some((h) => Math.abs(x - h.x) < h.w / 2 && Math.abs(z - h.z) < h.d / 2))).length).toBe(0);
  });

  it('neither float nor lie wholly under the ground', () => {
    for (const one of pieces) {
      const over = corners(one).map(([x, y, z]) => y - ejectaGround(x, z));
      expect(Math.min(...over), `a ${one.kind} at ${one.x.toFixed(1)} ${one.z.toFixed(1)} floats: settle() it`).toBeLessThan(0);
      expect(Math.max(...over), `a ${one.kind} at ${one.x.toFixed(1)} ${one.z.toFixed(1)} is buried: settle() it`).toBeGreaterThan(0.03);
    }
  });
});

describe('what flies to where it lies', () => {
  const { flights } = geometry.userData;
  const flying = flights.map((flight, i) => ({ flight, piece: pieces[i] })).filter(({ flight }) => flight.mode === 'fly');
  const named = ({ kind, x, z }) => `a ${kind} at ${x.toFixed(1)} ${z.toFixed(1)}`;

  it('is every piece but the slabs stuck in the rim', () => {
    expect(flights.length).toBe(pieces.length);
    expect(flying.length).toBe(pieces.filter((one) => !one.stuck).length);
    expect(pieces.filter((one) => one.stuck).every((one) => one.kind === 'slab')).toBe(true);
  });

  it('starts near the crater just after the hit, leaves it steeply and lands within the planned seconds', () => {
    for (const { flight, piece } of flying) {
      const [vx, vy, vz] = flight.speed;
      expect(Math.hypot(flight.from[0] - HIT.x, flight.from[2] - HIT.z), named(piece)).toBeLessThanOrEqual(16);
      expect(flight.start).toBeGreaterThanOrEqual(0);
      expect(flight.start).toBeLessThanOrEqual(THROWN.starts);
      expect(flight.lands, named(piece)).toBeGreaterThanOrEqual(THROWN.lands[0]);
      expect(flight.lands, named(piece)).toBeLessThanOrEqual(THROWN.lands[1]);
      expect(Math.hypot(vx, vy, vz), named(piece)).toBeLessThanOrEqual(THROWN.fastest);
      expect(vy, `${named(piece)} leaves flatter than 45 degrees: give it a longer flight in fly() of thrown.js`).toBeGreaterThan(Math.hypot(vx, vz));
    }
  });

  it('ends in the place and turn in which its piece lies', () => {
    for (const [i, flight] of flights.entries()) {
      const one = pieces[i];
      const lands = flight.lands ?? 20;
      if (flight.mode === 'fly') {
        const { at } = flightAt(flight, lands);
        expect(Math.hypot(...at.map((v, k) => v - one.centre[k])), `${named(one)} comes down beside its place: speedFor() in thrown.js`).toBeLessThan(1e-6);
      }
      for (const corner of corners(one).filter((_, k) => k % 7 === 0)) {
        const before = cornerAt(flight, corner, lands - 1e-4);
        expect(Math.hypot(...before.map((v, k) => v - corner[k])), `${named(one)} jumps as it lands: end its turn and path in turnAt() and flightAt()`).toBeLessThan(0.05);
        expect(Math.hypot(...cornerAt(flight, corner, lands + 30).map((v, k) => v - corner[k]))).toBeLessThan(1e-9);
      }
    }
  });

  it('is not seen before the hit', () => {
    for (const [i, flight] of flights.entries()) expect(cornerAt(flight, corners(pieces[i])[0], -0.01)).toBeNull();
  });

  it('goes through no wall that stands at that time, and never under the ground', () => {
    const walls = wallsOf(buildings, farHouses());
    const through = [];
    const under = [];
    for (const { flight, piece } of flying) {
      const room = piece.size / 2;
      for (let since = flight.start; since < flight.lands; since += 0.04) {
        const [x, y, z] = flightAt(flight, since).at;
        if (y < surfaceAt(x, z, since) - 0.05) under.push(named(piece));
        for (const w of walls) {
          if (x <= w.x0 - room || x >= w.x1 + room || z <= w.z0 - room || z >= w.z1 + room) continue;
          const top = since < w.falls ? w.full : w.after(Math.min(w.x1, Math.max(w.x0, x)), Math.min(w.z1, Math.max(w.z0, z)));
          if (y - room < top) through.push(named(piece));
        }
      }
    }
    expect([...new Set(through)], 'give these a higher flight in fly() of thrown.js').toEqual([]);
    expect([...new Set(under)], 'give these a higher flight in fly() of thrown.js').toEqual([]);
  });

  it('rains small clods that end under the ground, through no wall on their way', () => {
    const { pieces: clods, flights: paths } = clodGeometry(buildings).userData;
    expect(clods.length).toBeGreaterThanOrEqual(EJECTA.clods * 0.9);
    const walls = wallsOf(buildings, farHouses());
    const wrong = new Set();
    for (const [i, flight] of paths.entries()) {
      const room = clods[i].size / 2;
      expect(flight.mode).toBe('fly');
      const [ex, ey, ez] = flightAt(flight, flight.lands).at;
      expect(ey, 'a clod that ends above the ground would vanish in the air: sink its centre in clodGeometry()').toBeLessThan(surfaceAt(ex, ez, flight.lands));
      for (let since = flight.start; since < flight.lands - 0.2; since += 0.08) {
        const [x, y, z] = flightAt(flight, since).at;
        if (y < surfaceAt(x, z, since) - 0.05) wrong.add(named(clods[i]));
        for (const w of walls) {
          if (x <= w.x0 - room || x >= w.x1 + room || z <= w.z0 - room || z >= w.z1 + room) continue;
          if (y - room < (since < w.falls ? w.full : w.after(Math.min(w.x1, Math.max(w.x0, x)), Math.min(w.z1, Math.max(w.z0, z))))) wrong.add(named(clods[i]));
        }
      }
    }
    expect([...wrong], 'give these a higher flight in fly() of thrown.js').toEqual([]);
  });

  it('is the same in two runs', () => {
    const again = ejectaGeometry(createLayout());
    expect(again.userData.flights).toEqual(flights);
    expect(again.getAttribute('flySpeed').array).toEqual(geometry.getAttribute('flySpeed').array);
  });
});

describe('the heavier lumps that come down outside the cloud', () => {
  const rain = clodGeometry(buildings);
  const { heavy } = rain.userData;
  const at = rain.getAttribute('position');
  const cornersOf = ({ from, to }) => Array.from({ length: to - from }, (_, k) => [at.getX(from + k), at.getY(from + k), at.getZ(from + k)]);
  const named = ({ x, z }) => `a lump at ${x.toFixed(1)} ${z.toFixed(1)}`;

  it('are about as many as planned, of the planned sizes, far out, few toward the sea', () => {
    expect(heavy.pieces.length, 'EJECTA.heavy in ejecta.js').toBeGreaterThanOrEqual(270);
    for (const piece of heavy.pieces) {
      const off = Math.hypot(piece.x - HIT.x, piece.z - HIT.z);
      expect(off, named(piece)).toBeGreaterThanOrEqual(EJECTA.heavyFrom - 1e-6);
      expect(off, named(piece)).toBeLessThanOrEqual(EJECTA.heavyTo + 1e-6);
      expect(piece.size).toBeGreaterThanOrEqual(0.45);
      expect(piece.size).toBeLessThanOrEqual(1.1);
    }
    expect(heavy.pieces.filter((one) => one.x < HIT.x).length, 'heavyLumps() in ejecta.js skips most toward the sea (-x)').toBeLessThan(heavy.pieces.length / 4);
  });

  it('lie in no house, on free ground', () => {
    const far = farHouses();
    const within = heavy.pieces.filter((one) => cornersOf(one).some(([x, , z]) => buildings.some((b) => inside(b, x, z))
      || far.some((h) => Math.abs(x - h.x) < h.w / 2 && Math.abs(z - h.z) < h.d / 2)));
    expect(within.map(named), 'keep them on dry ground in heavyLumps()').toEqual([]);
  });

  it('neither float nor lie wholly under the ground', () => {
    for (const one of heavy.pieces) {
      const over = cornersOf(one).map(([x, y, z]) => y - ejectaGround(x, z));
      expect(Math.min(...over), `${named(one)} floats: settle() it`).toBeLessThan(0);
      expect(Math.max(...over), `${named(one)} is buried: settle() it`).toBeGreaterThan(0.03);
    }
  });

  it('fly to where they lie and stay there, through no wall and never under the ground', () => {
    const walls = wallsOf(buildings, farHouses());
    const wrong = new Set();
    for (const [i, flight] of heavy.flights.entries()) {
      const one = heavy.pieces[i];
      const room = one.size / 2;
      expect(flight.mode).toBe('fly');
      expect(Math.hypot(...flightAt(flight, flight.lands).at.map((v, k) => v - one.centre[k])), `${named(one)} comes down beside its place`).toBeLessThan(1e-6);
      for (const corner of cornersOf(one).filter((_, k) => k % 11 === 0)) {
        expect(Math.hypot(...cornerAt(flight, corner, flight.lands + 30).map((v, k) => v - corner[k]))).toBeLessThan(1e-9);
      }
      for (let since = flight.start; since < flight.lands; since += 0.06) {
        const [x, y, z] = flightAt(flight, since).at;
        if (y < surfaceAt(x, z, since) - 0.05) wrong.add(named(one));
        for (const w of walls) {
          if (x <= w.x0 - room || x >= w.x1 + room || z <= w.z0 - room || z >= w.z1 + room) continue;
          if (y - room < (since < w.falls ? w.full : w.after(Math.min(w.x1, Math.max(w.x0, x)), Math.min(w.z1, Math.max(w.z0, z))))) wrong.add(named(one));
        }
      }
    }
    expect([...wrong], 'give these a higher flight in fly() of thrown.js').toEqual([]);
  });

  it('are the same in two runs', () => {
    expect(clodGeometry(createLayout()).userData.heavy.flights).toEqual(heavy.flights);
  });
});
