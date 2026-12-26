import { Quaternion, Vector3 } from 'three';

export const FALL_STEP = 1 / 120;
const STEPS = 480;
const FIRST = 30;
const GRAVITY = 9.8;
const OPEN = new Set(['floor', 'trackbed', 'beam', 'roof', 'door', 'train']);

export function solidsForPieces(level, open = false) {
  const standing = level.turn.there ? level.moving(open ? level.turn.glide : 0) : [];
  return [...level.boxes, ...standing].filter((box) => !OPEN.has(box.kind));
}

const flatGround = () => 0;

function trackGround(x, z) {
  if (z > -4 && z < 4.25 && Math.abs(x) < 14.2) return 0;
  return z > -7.4 && z <= -4 ? -1.02 : -1.7;
}

// Written out without arrays or objects: this runs in every step of every piece, and what it threw away made the garbage
// collector stop a picture.
function pushOut(p, v, radius, boxes) {
  let met = false;
  for (const { min, max } of boxes) {
    if (p.x <= min[0] - radius || p.x >= max[0] + radius || p.z <= min[2] - radius || p.z >= max[2] + radius || p.y <= min[1] - radius || p.y >= max[1] + radius) continue;
    let axis = 'x';
    let face = min[0] - radius;
    let least = Math.abs(face - p.x);
    if (Math.abs(max[0] + radius - p.x) < least) {
      face = max[0] + radius;
      least = Math.abs(face - p.x);
    }
    // Never downwards: the floor would lift it straight back into the box.
    if (Math.abs(max[1] + radius - p.y) < least) {
      axis = 'y';
      face = max[1] + radius;
      least = Math.abs(face - p.y);
    }
    if (Math.abs(min[2] - radius - p.z) < least) {
      axis = 'z';
      face = min[2] - radius;
      least = Math.abs(face - p.z);
    }
    if (Math.abs(max[2] + radius - p.z) < least) {
      axis = 'z';
      face = max[2] + radius;
    }
    p[axis] = face;
    v[axis] *= -0.3;
    met = true;
  }
  return met;
}

const DOWN = new Vector3(0, -1, 0);
const turn = new Quaternion();
const long = new Vector3();
const level = new Vector3();
const lie = new Quaternion();

// The way of one solid piece in fixed steps of world time, so that it is the same at the same world time however the
// pictures came. Worked out only as far as asked: all of it at once is a picture that hitches at every fall.
export const groundOf = (level) => (level.turn.kind === 'train' ? trackGround : flatGround);

export function createFlight({ position, quaternion, velocity, spin, rate, radius, flat = null, rest = null, toStrike = false }, boxes, groundAt = trackGround) {
  const p = position.clone();
  const q = quaternion.clone();
  const v = velocity.clone();
  const axis = spin.clone().normalize();
  let turning = rate;
  let resting = 0;
  // Grows as it goes: room for the whole way at once is megabytes in the picture of a fall, and the collector stops it.
  const flight = { path: new Float32Array(FIRST * 7), length: 0, struck: null, landed: null };

  function step() {
    if (flight.length * 7 === flight.path.length) {
      const wider = new Float32Array(flight.path.length * 2);
      wider.set(flight.path);
      flight.path = wider;
    }
    const { path } = flight;
    let o = flight.length++ * 7;
    path[o++] = p.x;
    path[o++] = p.y;
    path[o++] = p.z;
    path[o++] = q.x;
    path[o++] = q.y;
    path[o++] = q.z;
    path[o] = q.w;
    v.y -= GRAVITY * FALL_STEP;
    const falling = v.y;
    p.addScaledVector(v, FALL_STEP);
    let met = false;
    // More than once, because out of one wall of a stair house can be into the next.
    for (let pass = 0; pass < 3 && pushOut(p, v, radius, boxes); pass++) met = true;
    q.premultiply(turn.setFromAxisAngle(axis, turning * FALL_STEP));
    const ground = groundAt(p.x, p.z) + radius;
    const down = p.y <= ground;
    if (down) p.y = ground;
    // Fast enough, or feet that already stand and pieces that slide along would be heard as falls.
    if (flight.landed === null && (met || down) && falling < -1) flight.landed = { at: flight.length * FALL_STEP, x: p.x, y: p.y, z: p.z };
    if (toStrike && (met || down)) flight.struck = { at: flight.length * FALL_STEP, position: p.clone(), quaternion: q.clone(), velocity: new Vector3(v.x, Math.abs(falling), v.z) };
    if (!down) return;
    if (v.y < -1) {
      v.y *= -0.3;
      v.x *= 0.62;
      v.z *= 0.62;
      turning *= 0.55;
    } else {
      v.y = 0;
      v.multiplyScalar(1 - 5.5 * FALL_STEP);
      turning *= 1 - 9 * FALL_STEP;
    }
    if (flat) {
      long.set(...flat).applyQuaternion(q);
      level.set(long.x, 0, long.z);
      if (level.lengthSq() > 1e-4) {
        lie.setFromUnitVectors(long, level.normalize()).multiply(q);
        q.slerp(lie, 9 * FALL_STEP);
      }
    }
    if (rest) {
      long.copy(rest).applyQuaternion(q);
      lie.setFromUnitVectors(long, DOWN).multiply(q);
      q.slerp(lie, 14 * FALL_STEP);
    }
    resting = v.lengthSq() < 0.01 ? resting + 1 : 0;
  }

  // Counted, because a test holds the work per picture down by steps: a clock would fail on a loaded machine.
  flight.advance = (time) => {
    const upTo = Math.min(STEPS, Math.floor(time / FALL_STEP) + 2);
    let made = 0;
    for (; flight.length < upTo && resting < 40 && !flight.struck; made++) step();
    return made;
  };
  return flight;
}

export function alongPath(flight, time, position, quaternion) {
  const { path } = flight;
  const last = flight.length - 1;
  const at = Math.min(last, Math.max(0, time / FALL_STEP));
  const i = Math.floor(at);
  const j = Math.min(last, i + 1);
  const k = at - i;
  const mix = (o) => path[i * 7 + o] + (path[j * 7 + o] - path[i * 7 + o]) * k;
  position.set(mix(0), mix(1), mix(2));
  quaternion.set(mix(3), mix(4), mix(5), mix(6)).normalize();
}
