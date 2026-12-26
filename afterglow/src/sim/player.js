import { BOTS, GUN, PLAYER, TIME } from './feel.js';
import { add, clear, hitBoxes, length, minus, sweptCapsule, unit, viewBasis } from './geometry.js';

export function createPlayer(start, hand = { kind: 'gun', rounds: GUN.rounds }) {
  return { ...start, vx: 0, vz: 0, cooldown: 0, sinceShot: Infinity, sinceThrow: Infinity, held: { ...hand }, dead: false };
}

export const eyeOf = (player) => [player.x, PLAYER.eye, player.z];

function slide(x, z, solids) {
  const radius = PLAYER.wallRadius;
  for (let pass = 0; pass < 2; pass++) {
    for (const { min, max } of solids) {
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

export function movePlayer(player, input, real, solids) {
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
  const [x, z] = slide(player.x + player.vx * real, player.z + player.vz * real, solids);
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

export const rateOf = (player) => Math.min(1, Math.max(TIME.crawl, Math.hypot(player.vx, player.vz) / PLAYER.speed, pushOfShot(player.sinceShot), pushOfShot(player.sinceThrow)));

export function aimPoint(eye, forward, bots, boxes) {
  const far = add(eye, forward, 40);
  const wall = hitBoxes(eye, far, boxes.map(({ min, max }) => ({ min, max })));
  let t = wall?.t ?? 1;
  let normal = wall?.normal ?? null;
  for (const bot of bots) {
    if (!bot.alive) continue;
    const hit = sweptCapsule(eye, far, [bot.x, bot.z], [bot.x, bot.z], BOTS.radius, BOTS.height);
    if (hit !== null && hit < t) [t, normal] = [hit, null];
  }
  return { point: add(eye, forward, 40 * t), normal };
}

export function aimShot(player, bots, boxes) {
  const eye = eyeOf(player);
  const { forward, right, up } = viewBasis(player.yaw, player.pitch);
  const { point, normal } = aimPoint(eye, forward, bots, boxes);
  const { muzzle } = PLAYER;
  let from = add(add(add(eye, right, muzzle.right), up, -muzzle.down), forward, muzzle.ahead);
  const way = minus(point, from);
  const stops = add(point, unit(way), -0.01);
  if (length(minus(point, eye)) <= muzzle.ahead + 0.1 || !clear(eye, from, boxes) || !clear(from, stops, boxes)) from = eye;
  return { from, dir: unit(minus(point, from)), point, normal };
}
