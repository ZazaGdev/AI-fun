import { Quaternion, Vector3 } from 'three';
import { createRandom } from '../rules/random.js';
import { box, lowest, overlap } from './boxes.js';

const PRESS = 0.006;
const NEAR = 0.82;
const UP = new Vector3(0, 1, 0);
const AHEAD = [new Vector3(1, 0, 0), new Vector3(0, 0, 1)];

const along = (from, step, count) => Array.from({ length: count }, (_, i) => from + i * step);
const LAYERS = [
  { x: [3.15, 3.71, 4.25], z: along(-3.14, 0.635, 9), tilt: 6 },
  { x: [3.41, 3.99], z: along(-2.82, 0.635, 8), tilt: 7 },
];
export const PER_SIDE = LAYERS.reduce((sum, layer) => sum + layer.x.length * layer.z.length, 0);

function shuffled(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function fits(one, others) {
  if (lowest(one) < -PRESS) return false;
  return others.every((other) => overlap(one, other) <= PRESS);
}

function drop(x, from, z, quaternion, others) {
  const at = new Vector3(x, from, z);
  const one = box(at, quaternion);
  const near = others.filter((other) => Math.hypot(other.position.x - x, other.position.z - z) < NEAR);
  let free = from;
  let blocked = -0.2;
  for (let y = from; y > -0.2; y -= 0.025) {
    one.position.y = y;
    if (!fits(one, near)) {
      blocked = y;
      break;
    }
    free = y;
  }
  for (let i = 0; i < 6; i++) {
    one.position.y = (free + blocked) / 2;
    if (fits(one, near)) free = one.position.y;
    else blocked = one.position.y;
  }
  one.position.y = free;
  return one;
}

// Turned step by step towards a lower middle, as gravity would, so that a sod leans on its neighbours and never floats.
function settle(x, z, quaternion, limit, others) {
  let best = drop(x, 0.7, z, quaternion, others);
  const turn = new Quaternion();
  const tried = new Quaternion();
  const up = new Vector3();
  for (let step = 0.06; step > 0.006;) {
    let found = null;
    for (const axis of AHEAD) {
      for (const way of [-1, 1]) {
        tried.copy(best.quaternion).premultiply(turn.setFromAxisAngle(axis, way * step));
        up.set(0, 1, 0).applyQuaternion(tried);
        if (Math.acos(Math.min(1, Math.abs(up.y))) > (limit * Math.PI) / 180) continue;
        const one = drop(x, best.position.y + 0.04, z, tried, others);
        if (one.position.y < (found ?? best).position.y - 0.0008) found = one;
      }
    }
    if (found) best = found;
    else step /= 2;
  }
  return best;
}

function makeSide(side, seed) {
  const random = createRandom(seed);
  const placed = [];
  const slots = [];
  LAYERS.forEach((layer, level) => {
    const spots = shuffled(layer.x.flatMap((x) => layer.z.map((z) => [x, z])), random);
    for (const [x, z] of spots) {
      const flipped = random() < 0.34;
      const yaw = (random() - 0.5) * 0.3 + Math.floor(random() * 4) * (Math.PI / 2);
      const quaternion = new Quaternion().setFromAxisAngle(UP, yaw);
      if (flipped) quaternion.multiply(new Quaternion().setFromAxisAngle(AHEAD[0], Math.PI));
      const one = settle(side * (x + (random() - 0.5) * 0.04), z + (random() - 0.5) * 0.03, quaternion, layer.tilt, placed);
      placed.push(one);
      slots.push({ position: one.position, quaternion: one.quaternion, flipped, level });
    }
  });
  return slots;
}

export const makeSlots = (seed = 5483) => [...makeSide(-1, seed), ...makeSide(1, seed + 1)];
