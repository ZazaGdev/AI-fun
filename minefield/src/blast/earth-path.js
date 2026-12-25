import { PIT, SOIL, squareAt, centreOf } from '../field/layout.js';
import { dampAt, soilHeight } from '../field/soil-height.js';
import { liftOf } from '../field/sod-shape.js';
import { createRandom } from '../rules/random.js';
import { GRAVITY } from './script.js';

export const CRUMBS = 3000;
export const CLODS = 60;
export const TUFTED = 20;
export const STEELS = 6;
export const STRIDE = 20;
export const HOP_AGAIN = { across: 0.45, up: 0.35 };
export const SUNK = 0.2;

const HALF_SOD = 0.27;
const TURF = -0.006;
// Because a crumb that lies on top of a sod or in the meadow at its own height is lost among 3 cm of grass.
const IN_THE_GRASS = 0.012;

export function groundFor({ closed, slots, lift = () => 0, soil = soilHeight }) {
  const heaped = slots.map(({ position, quaternion }) => {
    const normal = { x: 2 * (quaternion.x * quaternion.y - quaternion.w * quaternion.z), y: 1 - 2 * (quaternion.x ** 2 + quaternion.z ** 2), z: 2 * (quaternion.y * quaternion.z + quaternion.w * quaternion.x) };
    const up = Math.sign(normal.y) || 1;
    return { x: position.x, y: position.y + 0.05 * up * normal.y, z: position.z, nx: normal.x * up, ny: Math.max(0.3, normal.y * up), nz: normal.z * up };
  });
  return (x, z, time = 0) => {
    if (Math.abs(x) < PIT && Math.abs(z) < PIT) {
      const square = squareAt(x, z);
      if (square >= 0 && closed(square)) {
        const [cx, cz] = centreOf(square);
        if (Math.abs(x - cx) < HALF_SOD && Math.abs(z - cz) < HALF_SOD) return { y: liftOf(square) + IN_THE_GRASS, soil: false };
      }
      return { y: soil(x, z) + lift(x, z, time), soil: true };
    }
    let y = TURF + IN_THE_GRASS;
    for (const slot of heaped) {
      if (Math.abs(x - slot.x) < HALF_SOD && Math.abs(z - slot.z) < HALF_SOD) y = Math.max(y, slot.y + IN_THE_GRASS - (slot.nx * (x - slot.x) + slot.nz * (z - slot.z)) / slot.ny);
    }
    return { y, soil: false };
  };
}

const gauss = (random) => (random() + random() + random() + random() - 2) * 0.866;

const flying = (p, v, drag, time) => {
  const terminal = -GRAVITY / drag;
  const share = -Math.expm1(-drag * time) / drag;
  return [p[0] + v[0] * share, p[1] + terminal * time + (v[1] - terminal) * share, p[2] + v[2] * share];
};

function downTo(p, v, drag, level) {
  const top = v[1] > 0 ? Math.log1p((drag * v[1]) / GRAVITY) / drag : 0;
  if (flying(p, v, drag, top)[1] <= level) return top;
  let low = top;
  let high = top + 6;
  for (let i = 0; i < 16; i++) {
    const middle = (low + high) / 2;
    if (flying(p, v, drag, middle)[1] > level) low = middle;
    else high = middle;
  }
  return high;
}

const solve = (from, to, up) => (up + Math.sqrt(Math.max(0, up * up + 2 * GRAVITY * (from - to)))) / GRAVITY;

export function writePath(row, at, { p, v, drag, release, size, spin, ground, bounce, tag }) {
  const rest = size * SUNK;
  let under = ground(p[0], p[2], release);
  let time = downTo(p, v, drag, under.y + rest);
  let hit = flying(p, v, drag, time);
  for (let round = 0; round < 2; round++) {
    under = ground(hit[0], hit[2], release + time);
    time = downTo(p, v, drag, under.y + rest);
    hit = flying(p, v, drag, time);
  }
  under = ground(hit[0], hit[2], release + time);
  // It has run into the side of something, a sod or the wall of the pit, and comes up onto it.
  if (under.y + rest > hit[1] + 0.02) hit[1] = under.y + rest;
  const down = -GRAVITY / drag + (v[1] + GRAVITY / drag) * Math.exp(-drag * time);
  const share = Math.exp(-drag * time);
  const hop = [v[0] * share * bounce.across, Math.max(0, -down) * bounce.up, v[2] * share * bounce.across];
  let after = (2 * hop[1]) / GRAVITY;
  for (let round = 0; round < 3; round++) after = solve(hit[1], ground(hit[0] + hop[0] * after, hit[2] + hop[2] * after, release + time + after).y + rest, hop[1]);
  const put = () => row.set([p[0], p[1], p[2], release, v[0], v[1], v[2], drag, hit[0], hit[1], hit[2], time, hop[0], hop[1], hop[2], after, size, 0, spin, 0], at);
  put();
  let lies = restOf(row, at);
  under = ground(lies.x, lies.z, lies.after);
  // A second hop over an edge would leave the thing in the air or in the sod, so it stays where it first struck.
  if (Math.abs(lies.y - under.y - rest) > 0.004) {
    hop[0] = 0;
    hop[2] = 0;
    for (let round = 0; round < 3; round++) {
      put();
      lies = restOf(row, at);
      under = ground(hit[0], hit[2], lies.after);
      if (under.y + rest > hit[1] + (hop[1] * hop[1]) / (2 * GRAVITY)) hit[1] = under.y + rest;
      after = solve(hit[1], under.y + rest, hop[1]);
    }
    put();
    lies = restOf(row, at);
    under = ground(lies.x, lies.z, lies.after);
  }
  row[at + 17] = dampAt(lies.x, lies.z);
  row[at + 19] = under.soil ? tag : -1 - tag;
}

export function restOf(row, at) {
  const [hx, hy, hz] = [row[at + 8], row[at + 9], row[at + 10]];
  const [vx, vy, vz, time] = [row[at + 12], row[at + 13], row[at + 14], row[at + 15]];
  const again = Math.abs(vy - GRAVITY * time) * HOP_AGAIN.up;
  const long = (2 * again) / GRAVITY;
  return {
    x: hx + vx * time + vx * HOP_AGAIN.across * long,
    y: hy + vy * time - (GRAVITY / 2) * time * time,
    z: hz + vz * time + vz * HOP_AGAIN.across * long,
    after: row[at + 3] + row[at + 11] + time + long,
  };
}

const along = (lean, heading) => [Math.sin(lean) * Math.cos(heading), Math.cos(lean), Math.sin(lean) * Math.sin(heading)];

const unit = (v) => {
  const length = Math.hypot(...v);
  return v.map((value) => value / length);
};

const shaken = (direction, random, by) => unit(direction.map((value) => value + gauss(random) * by));

const BOUNCE = { across: 0.3, up: 0.16 };
const CLOD_BOUNCE = { across: 0.42, up: 0.2 };
const CLUMPS = 14;

export function createJob({ seed, blast, index, ground, into }) {
  const random = createRandom(Math.imul(seed | 0, 1540483477) ^ (blast.square * 7919 + 5));
  const made = into ?? { crumbs: new Float32Array(CRUMBS * STRIDE), clods: new Float32Array(CLODS * STRIDE), tufts: new Float32Array(TUFTED * STRIDE), steel: new Float32Array(STEELS * STRIDE) };
  const widths = blast.fingers.reduce((sum, finger) => sum + finger.width, 0);
  const clumps = blast.fingers.map((finger) => Array.from({ length: CLUMPS }, (_, i) => {
    const s = 0.3 + 0.7 * ((i + random()) / CLUMPS) ** 0.75;
    return { s, direction: shaken(along(finger.lean, finger.heading), random, 0.04), delay: (1 - s) * 0.1 + random() * 0.02 };
  }));
  const fingerAt = (share) => {
    let left = share * widths;
    const found = blast.fingers.findIndex((finger) => (left -= finger.width) < 0);
    return found < 0 ? blast.fingers.length - 1 : found;
  };
  const from = (spread) => {
    const angle = random() * Math.PI * 2;
    const far = Math.sqrt(random()) * spread;
    return [blast.x + Math.cos(angle) * far, SOIL + 0.01 + random() * 0.05, blast.z + Math.sin(angle) * far];
  };
  const spin = () => (3 + random() * 14) * (random() < 0.5 ? -1 : 1);

  const thrown = ({ size, heavy, bounce }) => {
    const f = fingerAt(random());
    const finger = blast.fingers[f];
    const clump = clumps[f][Math.floor(random() * CLUMPS)];
    const s = clump.s * (1 + gauss(random) * 0.05);
    const direction = shaken(clump.direction, random, 0.016);
    const speed = finger.speed * s * blast.strength ** 0.3;
    const drag = finger.drag * (0.75 + random() * 0.5) * (heavy ? 0.45 : 1.15 - Math.min(0.4, size * 80));
    return { p: from(finger.width / 2), v: direction.map((value) => value * speed), drag, release: blast.at + clump.delay + random() * 0.02, size, spin: spin(), ground, bounce, tag: index };
  };
  const low = ({ size, speeds, lifts, drags, bounce }) => {
    const heading = random() * Math.PI * 2;
    const lift = lifts[0] + random() * (lifts[1] - lifts[0]);
    const direction = along(Math.PI / 2 - lift, heading);
    const speed = speeds[0] + random() * (speeds[1] - speeds[0]);
    const drag = drags[0] + random() * (drags[1] - drags[0]);
    return { p: from(0.14), v: direction.map((value) => value * speed), drag, release: blast.at + random() * 0.06, size, spin: spin(), ground, bounce, tag: index };
  };

  const crumb = (k) => {
    const size = 0.0028 + random() ** 2.4 * 0.0112;
    // Lifted well over the flat, because from the bottom of a hole a flat throw only runs into the side of the next sod.
    const one = k % 3 ? thrown({ size, heavy: false, bounce: BOUNCE }) : low({ size, speeds: [1.2, 6], lifts: [0.5, 1.15], drags: [0.8, 2.6], bounce: BOUNCE });
    writePath(made.crumbs, k * STRIDE, one);
  };
  const clod = (k) => {
    const size = 0.014 + random() ** 2.4 * 0.036;
    const one = k % 3 ? thrown({ size, heavy: true, bounce: CLOD_BOUNCE }) : low({ size, speeds: [1.5, 4.5], lifts: [0.55, 1.2], drags: [0.3, 0.8], bounce: CLOD_BOUNCE });
    writePath(made.clods, k * STRIDE, one);
    if (k % 3 === 0) made.tufts.set(made.clods.subarray(k * STRIDE, (k + 1) * STRIDE), (k / 3) * STRIDE);
  };
  const steel = (k) => writePath(made.steel, k * STRIDE, low({ size: 0.022 + random() * 0.018,speeds: [4, 8], lifts: [0.6, 1.2], drags: [0.2, 0.5], bounce: CLOD_BOUNCE }));

  const total = CRUMBS + CLODS + STEELS;
  let done = 0;
  return {
    ...made,
    total,
    get done() { return done; },
    written() {
      const clods = Math.min(CLODS, Math.max(0, done - CRUMBS));
      return { crumbs: Math.min(CRUMBS, done), clods, tufts: Math.ceil(clods / 3), steel: Math.max(0, done - CRUMBS - CLODS) };
    },
    step(most) {
      const until = Math.min(total, done + most);
      const taken = until - done;
      for (; done < until; done++) {
        if (done < CRUMBS) crumb(done);
        else if (done < CRUMBS + CLODS) clod(done - CRUMBS);
        else steel(done - CRUMBS - CLODS);
      }
      return taken;
    },
  };
}
