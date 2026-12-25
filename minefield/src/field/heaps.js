import { Quaternion, Vector3 } from 'three';
import { createRandom } from '../rules/random.js';
import { PIT, SOD, THICK } from './layout.js';
import { clamp } from './noise.js';

export const PER_SIDE = 43;
export const PRESS = 0.022;
export const HIGHEST = 0.45;
export const BEND = 0.03;

const HALF = SOD / 2;
const CELL = 0.02;
const AREA = { near: 2.7, far: 5.1, z0: -3.5, z1: 2.7 };
const MIDDLE = { x: 3.75, z: -0.45 };
const ACROSS = Math.ceil((AREA.far - AREA.near) / CELL);
const ALONG = Math.ceil((AREA.z1 - AREA.z0) / CELL);
const TRIES = 70;
const STEEPEST = Math.tan((29 * Math.PI) / 180);
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(1, 0, 0);

function footprint(map, left, cx, cz, cos, sin) {
  const reach = HALF * (Math.abs(cos) + Math.abs(sin));
  const found = [];
  const i1 = Math.min(ACROSS - 1, Math.ceil((cx + reach - left) / CELL));
  const j1 = Math.min(ALONG - 1, Math.ceil((cz + reach - AREA.z0) / CELL));
  for (let j = Math.max(0, Math.floor((cz - reach - AREA.z0) / CELL)); j <= j1; j++) {
    const dz = AREA.z0 + (j + 0.5) * CELL - cz;
    for (let i = Math.max(0, Math.floor((cx - reach - left) / CELL)); i <= i1; i++) {
      const dx = left + (i + 0.5) * CELL - cx;
      const u = dx * cos + dz * sin;
      const v = dz * cos - dx * sin;
      if (Math.abs(u) <= HALF && Math.abs(v) <= HALF) found.push({ u, v, cell: j * ACROSS + i, h: map[j * ACROSS + i] });
    }
  }
  return found;
}

// The plane a board would settle into: fitted again and again with the weight on what sticks up, because only that carries it.
function rest(points) {
  let slopeU = 0;
  let slopeV = 0;
  let level = 0;
  for (let round = 0; round < 4; round++) {
    let w = 0;
    let h = 0;
    let uu = 0;
    let vv = 0;
    let uh = 0;
    let vh = 0;
    for (const p of points) {
      const weight = round === 0 || p.h > level + slopeU * p.u + slopeV * p.v - 0.012 ? 1 : 0.06;
      w += weight;
      h += weight * p.h;
      uu += weight * p.u * p.u;
      vv += weight * p.v * p.v;
      uh += weight * p.u * p.h;
      vh += weight * p.v * p.h;
    }
    level = h / w;
    slopeU = uh / uu;
    slopeV = vh / vv;
  }
  const steep = Math.hypot(slopeU, slopeV);
  if (steep > STEEPEST) {
    slopeU *= STEEPEST / steep;
    slopeV *= STEEPEST / steep;
  }
  let highest = -Infinity;
  for (const p of points) highest = Math.max(highest, p.h - slopeU * p.u - slopeV * p.v);
  level = Math.max(highest - PRESS, -0.006 + (Math.abs(slopeU) + Math.abs(slopeV)) * HALF);
  return { level, slopeU, slopeV };
}

function bendOf(points, plane, along) {
  const sums = [0, 0];
  const counts = [0, 0];
  for (const p of points) {
    const far = Math.abs(p[along]) / HALF;
    const which = far > 0.72 ? 1 : far < 0.35 ? 0 : -1;
    if (which < 0) continue;
    sums[which] += plane.level + plane.slopeU * p.u + plane.slopeV * p.v - p.h;
    counts[which]++;
  }
  return clamp(sums[1] / counts[1] - sums[0] / counts[0], 0, BEND);
}

function makeSide(side, seed) {
  const random = createRandom(seed);
  const map = new Float32Array(ACROSS * ALONG);
  const left = side > 0 ? AREA.near : -AREA.far;
  const slots = [];
  const gauss = () => random() + random() + random() - 1.5;
  while (slots.length < PER_SIDE) {
    let best = null;
    for (let tried = 0; tried < TRIES; tried++) {
      const x = side * clamp(MIDDLE.x + gauss() * 0.75, 3.0, 4.75);
      const z = clamp(MIDDLE.z + gauss() * 2.3 + (random() - 0.5) * 1.2, -3.1, 2.3);
      const yaw = random() * Math.PI * 2;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const reach = HALF * (Math.abs(cos) + Math.abs(sin)) + 0.05;
      if (side * x - reach < PIT + 0.03 || z + reach > 2.62 || z - reach < -3.45) continue;
      const points = footprint(map, left, x, z, cos, sin);
      const plane = rest(points);
      const tall = plane.level + (Math.abs(plane.slopeU) + Math.abs(plane.slopeV)) * HALF + THICK * 1.15;
      if (tall > HIGHEST - 0.015) continue;
      let gap = 0;
      for (const p of points) gap += plane.level + plane.slopeU * p.u + plane.slopeV * p.v - p.h;
      const out = ((side * x - MIDDLE.x) / 0.7) ** 2 + ((z - MIDDLE.z) / 2.4) ** 2;
      const score = plane.level + (gap / points.length) * 0.8 + out * 0.035 + random() * 0.012;
      if (!best || score < best.score) best = { score, x, z, cos, sin, yaw, plane, points };
    }
    if (!best) continue;
    const { x, z, cos, sin, yaw, plane, points } = best;
    const flipped = random() < 0.48;
    const bend = [bendOf(points, plane, 'u'), bendOf(points, plane, 'v')];
    const grade = Math.hypot(1, plane.slopeU, plane.slopeV);
    // Short of the edge, because a tilted box covers less ground than its plain square says.
    for (const p of points) {
      if (Math.max(Math.abs(p.u), Math.abs(p.v)) < HALF - 0.015) map[p.cell] = Math.max(map[p.cell], plane.level + plane.slopeU * p.u + plane.slopeV * p.v + THICK * grade);
    }
    const normal = new Vector3(-(plane.slopeU * cos - plane.slopeV * sin), 1, -(plane.slopeU * sin + plane.slopeV * cos)).normalize();
    const quaternion = new Quaternion().setFromUnitVectors(UP, normal).multiply(new Quaternion().setFromAxisAngle(UP, -yaw));
    if (flipped) quaternion.multiply(new Quaternion().setFromAxisAngle(AHEAD, Math.PI));
    const position = new Vector3(x, plane.level, z).addScaledVector(normal, THICK / 2);
    slots.push({ position, quaternion, flipped, bend: flipped ? bend.map((value) => -value) : bend });
  }
  return slots;
}

export const makeSlots = (seed = 5483) => [...makeSide(-1, seed), ...makeSide(1, seed + 1)];

// The first slot in the order of filling, because that is the one whose sod flattens the grass there.
export function createSlotUnder(slots) {
  const flat = slots.map((slot) => {
    const u = new Vector3(1, 0, 0).applyQuaternion(slot.quaternion);
    const v = new Vector3(0, 0, 1).applyQuaternion(slot.quaternion);
    const ul = Math.hypot(u.x, u.z);
    const vl = Math.hypot(v.x, v.z);
    return { x: slot.position.x, z: slot.position.z, ux: u.x / ul, uz: u.z / ul, vx: v.x / vl, vz: v.z / vl };
  });
  return (x, z) => flat.findIndex((s) => {
    const dx = x - s.x;
    const dz = z - s.z;
    return Math.abs(dx * s.ux + dz * s.uz) < HALF && Math.abs(dx * s.vx + dz * s.vz) < HALF;
  });
}
