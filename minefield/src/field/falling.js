import { InstancedBufferAttribute, InstancedBufferGeometry, Sphere, Vector3, Quaternion } from 'three/webgpu';
import { attribute, cameraViewMatrix, cos, float, mix, normalize, sin, smoothstep, step, varying, vec3, vec4 } from 'three/tsl';
import { createRandom } from '../rules/random.js';
import { EMPTIED } from '../blast/crater.js';
import { clockBefore, clockNow } from '../picture/frame.js';
import { JERK, poseOf } from '../play/motion.js';
import { finish, lump } from './crumbs.js';
import { PIT, SQUARES, THICK } from './layout.js';
import { HALF_SOD } from './sod-shape.js';
import { turned } from './sod-pose.js';
import { dampAt, soilHeight } from './soil-height.js';
import { EVER, craterHere, earthAt } from './soil.js';

export const EACH = 36;
export const NEVER = 1e9;
const PER_PICTURE = 3;
const GRAVITY = 9.8;
const STEP = 0.008;

const pose = new Float32Array(12);
const turn = new Quaternion();
const worldAt = (square, t, move, local, into) => {
  poseOf(square, t, move, 0, pose);
  turn.set(pose[4], pose[5], pose[6], pose[7]);
  return into.copy(local).applyQuaternion(turn).add({ x: pose[0], y: pose[1], z: pose[2] });
};

const room = () => ({ start: new Float32Array(EACH * 4), velocity: new Float32Array(EACH * 4), look: new Float32Array(EACH * 4) });
const local = new Vector3();
const at = new Vector3();
const ahead = new Vector3();
const behind = new Vector3();

// Where a crumb that leaves at p with velocity v comes to rest, and after how long: on the soil in the pit, on the turf outside it.
function fall(p, v, size) {
  const until = (ground) => Math.max(0, (v.y + Math.sqrt(Math.max(0, v.y * v.y + 2 * GRAVITY * (p.y - ground)))) / GRAVITY);
  const outside = (time) => Math.abs(p.x + v.x * time) >= PIT || Math.abs(p.z + v.z * time) >= PIT;
  const turf = 0.004 + size * 0.3;
  if (p.y > turf && outside(until(turf))) return until(turf);
  let ground = -THICK + 0.006;
  for (let round = 0; round < 2; round++) {
    const time = until(ground);
    ground = soilHeight(p.x + v.x * time, p.z + v.z * time) + size * 0.25;
  }
  const time = until(ground);
  // Because the pit's wall stands in the way: without this a crumb that leaves below the turf comes to rest inside it.
  if (outside(time)) {
    const edge = PIT - 0.008;
    if (time > 0) {
      v.x = (Math.min(edge, Math.max(-edge, p.x + v.x * time)) - p.x) / time;
      v.z = (Math.min(edge, Math.max(-edge, p.z + v.z * time)) - p.z) / time;
    }
  }
  return time;
}

// The crumbs one flying sod loses: a pure function of the square and its flight, so that a moment can be taken again.
export function crumbsOf(square, move, into = room()) {
  const random = createRandom(8100 + square * 131 + Math.round(move.start * 997));
  const { start, velocity, look } = into;
  for (let k = 0; k < EACH; k++) {
    // Most as the sod tears loose, the rest along its way.
    const released = move.start + JERK * 0.6 + (k < EACH * 0.55 ? random() * 0.08 : random() * move.duration * 0.8);
    const side = Math.floor(random() * 4);
    const along = (random() - 0.5) * 2 * HALF_SOD;
    const edge = HALF_SOD * (0.75 + random() * 0.25);
    local.set([edge, -edge, along, along][side], -THICK / 2 + random() * THICK * 0.8, [along, along, edge, -edge][side]);
    worldAt(square, released, move, local, at);
    worldAt(square, released + STEP, move, local, ahead);
    worldAt(square, released - STEP, move, local, behind);
    const carried = 0.15 + random() * 0.45;
    const v = ahead.sub(behind).multiplyScalar(carried / (2 * STEP));
    v.x += (random() - 0.5) * 0.5;
    v.z += (random() - 0.5) * 0.5;
    v.y += (random() - 0.6) * 0.3;
    const size = 0.0028 + random() ** 3 * 0.0062;
    start.set([at.x, at.y, at.z, released], k * 4);
    const rest = fall(at, v, size);
    velocity.set([v.x, v.y, v.z, rest], k * 4);
    look.set([size, dampAt(at.x + v.x * rest, at.z + v.z * rest), 8 + random() * 18, 0.75 + random() * 0.6], k * 4);
  }
  return into;
}

export function createFalling(library) {
  const count = SQUARES * EACH;
  // Rougher than the crumbs of the soil, because a smooth lump in the air against the grass reads as a pebble.
  const base = lump(1, 17, 0.45);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(base.index);
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  const make = () => new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const buffers = { start: make(), velocity: make(), look: make() };
  for (let i = 0; i < count; i++) buffers.start.array[i * 4 + 3] = NEVER;
  for (const [name, buffer] of Object.entries(buffers)) geometry.setAttribute(`f${name}`, buffer);
  geometry.instanceCount = count;
  geometry.boundingSphere = new Sphere(new Vector3(), 10);

  const start = attribute('fstart', 'vec4');
  const velocity = attribute('fvelocity', 'vec4');
  const look = attribute('flook', 'vec4');
  const local = attribute('position', 'vec3');
  const yaw = look.w.mul(37).add(look.z);
  const settled = vec4(0, sin(yaw.mul(0.5)), 0, cos(yaw.mul(0.5)));
  // A turn about an axis tipped out of the upright that unwinds to nothing, so that a crumb tumbles and then lies flat.
  const axis = vec3(cos(yaw.mul(3)).mul(0.8), 0.6, sin(yaw.mul(3)).mul(0.8));
  const spinOf = (time) => {
    const half = velocity.w.sub(time).mul(look.z).mul(0.5);
    return vec4(axis.mul(sin(half)), cos(half));
  };
  const timeAt = (clock) => clock.sub(start.w).clamp(0, velocity.w);
  const fallen = (time) => start.xyz.add(velocity.xyz.mul(time)).add(vec3(0, time.mul(time).mul(-GRAVITY / 2), 0));
  const tumbled = (vector, time) => turned(turned(vector, settled), spinOf(time));
  // A crumb lying where a crater is dug later goes with it, or it would hang over the hole.
  const dug = craterHere(fallen(velocity.w).xz, clockNow, float(EVER)).x;
  const kept = step(EMPTIED, dug).max(step(clockNow, start.w.add(velocity.w)));
  const place = (clock) => {
    const time = timeAt(clock);
    return tumbled(local, time).mul(look.x.mul(step(start.w, clock)).mul(kept)).add(fallen(time)).add(vec3(0, dug.mul(step(velocity.w, time)), 0));
  };
  const facing = attribute('normal', 'vec3');
  // The pictures are taken where the crumb comes to rest, so that they do not swim over it in flight and match the soil there.
  const at = varying(turned(local, settled).mul(look.x).add(fallen(velocity.w)));
  const resting = varying(turned(facing, settled));
  const own = varying(vec3(look.y, 0, look.w));
  const earth = earthAt(library, at, normalize(resting), vec3(own.x, own.y, 1));
  const world = varying(tumbled(facing, timeAt(clockNow)));
  const normal = cameraViewMatrix.mul(vec4(normalize(world).add(earth.bump.mul(1.7)), 0)).xyz;
  const color = earth.color.mul(own.z).mul(1.05);
  const under = smoothstep(-0.35, 0.4, varying(local.y));
  const mesh = finish(geometry, { position: place(clockNow), before: place(clockBefore), normal, color, roughness: 0.95, casts: true, occlusion: mix(float(0.4), float(1), under) });
  mesh.visible = false;

  const written = new Array(SQUARES).fill(null);
  const scratch = room();
  const list = Object.entries(buffers);
  return {
    mesh,
    // One flight worked through at loading, so that the first opening does not run this code cold.
    warm(move) {
      mesh.visible = true;
      crumbsOf(0, move, scratch);
    },
    update({ moves }) {
      let changed = false;
      for (let square = 0; square < SQUARES; square++) {
        if (written[square] !== null && moves.get(square) !== written[square]) {
          written[square] = null;
          changed = true;
          for (let k = 0; k < EACH; k++) buffers.start.array[(square * EACH + k) * 4 + 3] = NEVER;
        }
      }
      // Because an opening starts up to 80 flights at once, and working them all out in one picture stops it.
      for (let left = PER_PICTURE; left > 0; left--) {
        let next = -1;
        let first = Infinity;
        for (const [square, move] of moves) {
          if (written[square] !== move && move.start < first) {
            next = square;
            first = move.start;
          }
        }
        if (next < 0) break;
        const move = moves.get(next);
        written[next] = move;
        changed = true;
        crumbsOf(next, move, scratch);
        for (const [name, buffer] of list) buffer.array.set(scratch[name], next * EACH * 4);
      }
      if (changed) for (const [, buffer] of list) buffer.needsUpdate = true;
      mesh.visible = moves.size > 0;
    },
  };
}
