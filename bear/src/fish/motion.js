import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { STEPS_PER_SECOND } from '../day/numbers.js';
import { clamp, hash2, mix, smooth } from '../place/noise.js';
import { dayToWorld, turnToWorld } from './space.js';

export const KIND = { silver: 0, red: 1, golden: 2 };
export const SPINE = { samples: 20, from: -0.56, to: 0.54, still: 0.08 };
const BEATS = 3.5;
const LAG = 0.07;

export function looksOf(thing) {
  const chance = (n) => hash2(thing.id, n, 5485);
  return {
    kind: thing.kind === 'golden' ? KIND.golden : chance(1) < 0.55 ? KIND.red : KIND.silver,
    male: chance(2) < 0.6 ? 1 : 0.15,
    seed: chance(3),
    hand: chance(4) < 0.5 ? -1 : 1,
  };
}

export const archAngle = (s, { arch = 0 }) => -arch * (s - SPINE.still);

export function spineAngle(s, { curl, wave, phase }) {
  const tailward = clamp((0.34 - s) / 0.84, 0, 1);
  return curl * (s - SPINE.still) + wave * (0.08 + 0.92 * tailward ** 1.5) * Math.sin(phase + s * 7.5);
}

// Walked out from one still point in equal steps, so that the body keeps its length however it bends.
export function spineInto(out, offset, pose) {
  const step = (SPINE.to - SPINE.from) / (SPINE.samples - 1);
  const still = Math.round((SPINE.still - SPINE.from) / step);
  const set = (i, x, y, z) => {
    const s = SPINE.from + i * step;
    out.set([x, z, spineAngle(s, pose), y], offset + i * 4);
  };
  const home = SPINE.from + still * step;
  set(still, home, 0, 0);
  for (const way of [1, -1]) {
    let x = home;
    let y = 0;
    let z = 0;
    for (let i = still + way; i >= 0 && i < SPINE.samples; i += way) {
      const s = SPINE.from + (i - way / 2) * step;
      const [side, up] = [spineAngle(s, pose), archAngle(s, pose)];
      x += way * step * Math.cos(up) * Math.cos(side);
      y += way * step * Math.sin(up);
      z += way * step * Math.cos(up) * Math.sin(side);
      set(i, x, y, z);
    }
  }
  return out;
}

const X = new Vector3();
const Y = new Vector3();
const Z = new Vector3();
const M = new Matrix4();
const Q = new Quaternion();

export function facing(forward, up, roll, out = new Quaternion()) {
  X.fromArray(forward).normalize();
  Y.fromArray(up).addScaledVector(X, -Y.dot(X)).normalize();
  Z.crossVectors(X, Y);
  out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  return out.multiply(Q.setFromAxisAngle(X.set(1, 0, 0), roll));
}

export const velocityOf = ({ arc }, time) => [arc.velocity[0], arc.velocity[1] - arc.gravity * (time - arc.from / STEPS_PER_SECOND), arc.velocity[2]];

// Beside the paws and never inside one, because the forepaws stand at these places of the day.
const PAWS = [-0.28, 0.28];
const CLEAR = 0.27;

// On the side it landed on, or a fish that slides over a paw would change sides in one step.
function beside([x, , z], landed) {
  const near = smooth(-0.45, -0.75, z) * smooth(-1.6, -1.3, z);
  let push = 0;
  for (const paw of PAWS) {
    const side = Math.sign(landed - paw || -paw);
    push += side * Math.max(0, CLEAR - side * (x - paw)) * near;
  }
  return push;
}

export function poseOf(thing, time, slid) {
  const looks = looksOf(thing);
  const { seed, hand } = looks;
  const age = time - thing.startTime;
  const velocity = velocityOf(thing, time);
  const phase = age * BEATS * Math.PI * 2 + seed * 6.3;
  const gravity = thing.arc.gravity || 0;
  const late = turnToWorld([velocity[0], velocity[1] + gravity * LAG, velocity[2]]);
  const flat = Math.hypot(late[0], late[2]) || 1e-4;
  const h = [late[0] / flat, 0, late[2] / flat];
  const pitch = Math.atan2(late[1], flat);
  const top = Math.exp(-((velocity[1] / 2.4) ** 2));
  // Turned from the line of flight, because a fish seen head on is a thin oval and the player aims at it.
  const twist = hand * (0.5 + 0.45 * top);
  const c = Math.cos(twist);
  const s = Math.sin(twist);
  const forward = [(h[0] * c + h[2] * s) * Math.cos(pitch), Math.sin(pitch), (h[2] * c - h[0] * s) * Math.cos(pitch)];
  const up = [-h[0] * Math.sin(pitch), Math.cos(pitch), -h[2] * Math.sin(pitch)];
  let roll = hand * 0.62 + clamp(thing.spin * 0.22 * (age - 0.9), -0.8, 0.8);
  let curl = hand * mix(0.55, 2.1, top) * (0.85 + 0.3 * seed);
  let wave = 0.34 + 0.08 * Math.sin(age * 3 + seed * 9);
  let gape = 0.12 + 0.36 * top + 0.05 * Math.sin(phase * 0.5);
  let arch = 0.25 + 0.85 * top + 0.12 * Math.sin(phase);
  const place = [...thing.place];
  let beat = phase;
  let lying = 0;
  if (slid !== undefined) {
    const since = time - slid;
    const down = thing.sliding ? 1 : Math.exp(-(time - thing.arc.from / STEPS_PER_SECOND) / 0.15);
    roll = mix(roll, hand * 1.15 + 0.3 * Math.sin(since * 23), down);
    curl = mix(curl, 2.2 * Math.sin(since * 17 + seed * 5), down);
    wave = mix(wave, 0.5, down);
    beat = since * 34;
    lying = down * smooth(0, 0.1, since);
    gape = mix(gape, 0.2 + 0.15 * Math.sin(since * 19), down);
    arch = mix(arch, 0, down);
    place[1] += thing.length * (0.2 + 0.07 * Math.abs(Math.sin(since * 17))) * down;
    place[0] += beside(place, thing.landed) * smooth(0, 0.12, since) * down;
  }
  return {
    id: thing.id,
    position: dayToWorld(place),
    quaternion: facing(forward, up, roll).toArray(),
    length: thing.length,
    curl,
    wave,
    phase: beat,
    gape,
    arch,
    lying,
    ...looks,
  };
}
