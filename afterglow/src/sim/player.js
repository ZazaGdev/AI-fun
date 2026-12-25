import { BOTS, PLAYER, TIME } from './feel.js';
import { add, clear, firstBox, length, minus, sweptCapsule, unit, viewBasis } from './geometry.js';
import { BARRIERS, BOXES, PLAYER_START } from './room.js';

const SOLID = [...BOXES, ...BARRIERS].filter((box) => box.min[1] < PLAYER.height && box.max[1] > 0.1);

export function createPlayer() {
  return { ...PLAYER_START, vx: 0, vz: 0, cooldown: 0, sinceShot: Infinity, dead: false };
}

export const eyeOf = (player) => [player.x, PLAYER.eye, player.z];

function slide(x, z) {
  const radius = PLAYER.wallRadius;
  for (let pass = 0; pass < 2; pass++) {
    for (const { min, max } of SOLID) {
      const nx = Math.min(max[0], Math.max(min[0], x));
      const nz = Math.min(max[2], Math.max(min[2], z));
      const far = Math.hypot(x - nx, z - nz);
      if (far > 0 && far < radius) {
        x = nx + ((x - nx) / far) * radius;
        z = nz + ((z - nz) / far) * radius;
      }
    }
  }
  return [x, z];
}

export function movePlayer(player, input, real) {
  player.yaw = input.yaw;
  player.pitch = input.pitch;
  let { forward = 0, strafe = 0 } = input;
  const asked = Math.hypot(forward, strafe);
  if (asked > 1) [forward, strafe] = [forward / asked, strafe / asked];
  const [sin, cos] = [Math.sin(player.yaw), Math.cos(player.yaw)];
  const tx = (-sin * forward + cos * strafe) * PLAYER.speed;
  const tz = (-cos * forward - sin * strafe) * PLAYER.speed;
  const most = (PLAYER.speed / (asked > 0 ? PLAYER.startUp : PLAYER.stop)) * real;
  const gap = Math.hypot(tx - player.vx, tz - player.vz);
  const share = gap > most ? most / gap : 1;
  player.vx += (tx - player.vx) * share;
  player.vz += (tz - player.vz) * share;
  const [x, z] = slide(player.x + player.vx * real, player.z + player.vz * real);
  // The speed is what was really covered, so that pushing against a wall does not let time run.
  player.vx = (x - player.x) / real;
  player.vz = (z - player.z) / real;
  player.x = x;
  player.z = z;
}

export function pushOfShot(since) {
  if (since < TIME.pushHold) return 1;
  return Math.max(0, 1 - (since - TIME.pushHold) / TIME.pushFall);
}

export const rateOf = (player) => Math.min(1, Math.max(TIME.crawl, Math.hypot(player.vx, player.vz) / PLAYER.speed, pushOfShot(player.sinceShot)));

export function aimPoint(eye, forward, bots) {
  const far = add(eye, forward, 40);
  let t = firstBox(eye, far, BOXES) ?? 1;
  for (const bot of bots) {
    if (!bot.alive) continue;
    const hit = sweptCapsule(eye, far, [bot.x, bot.z], [bot.x, bot.z], BOTS.radius, BOTS.height);
    if (hit !== null && hit < t) t = hit;
  }
  return add(eye, forward, 40 * t);
}

export function aimShot(player, bots) {
  const eye = eyeOf(player);
  const { forward, right, up } = viewBasis(player.yaw, player.pitch);
  const point = aimPoint(eye, forward, bots);
  const { muzzle } = PLAYER;
  let from = add(add(add(eye, right, muzzle.right), up, -muzzle.down), forward, muzzle.ahead);
  const way = minus(point, from);
  const stops = add(point, unit(way), -0.01);
  if (length(minus(point, eye)) <= muzzle.ahead + 0.1 || !clear(eye, from, BOXES) || !clear(from, stops, BOXES)) from = eye;
  return { from, dir: unit(minus(point, from)), point };
}
