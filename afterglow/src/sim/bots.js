import { BOTS, PLAYER } from './feel.js';
import { add, anglesTo, clear, length, minus, unit, viewBasis } from './geometry.js';
import { BOXES, DOORWAYS, LINKS, PLACES } from './room.js';

export function sees(x, z, player) {
  const eye = [x, BOTS.eye, z];
  return clear(eye, [player.x, PLAYER.head, player.z], BOXES) || clear(eye, [player.x, PLAYER.chest, player.z], BOXES);
}

function between(random, least, most) {
  return least + (most - least) * random();
}

function createBot(id, place, [x, z]) {
  return { id, x, z, wasX: x, wasZ: z, facing: 0, state: 'walk', timer: 0, place, alive: true };
}

export function botAt(id, place) {
  return createBot(id, place, PLACES[place]);
}

export function botAtDoor(id, doorway) {
  const door = DOORWAYS[doorway];
  return createBot(id, door.place, door.inside);
}

export function choosePlace(bot, world) {
  let best = null;
  for (const name of LINKS[bot.place]) {
    const [x, z] = PLACES[name];
    let apart = 6;
    for (const other of world.bots) {
      if (other === bot || !other.alive) continue;
      const [ox, oz] = PLACES[other.place];
      apart = Math.min(apart, Math.hypot(x - ox, z - oz));
    }
    const near = Math.hypot(x - world.player.x, z - world.player.z) < 2.5 ? 2 : 0;
    const score = (sees(x, z, world.player) ? 2 : 0) + apart * 0.35 - near + world.random() * 1.5;
    if (best === null || score > best.score) best = { name, score };
  }
  bot.place = best.name;
  bot.state = 'walk';
}

function muzzleOf(bot, towards) {
  const centre = [bot.x, BOTS.hand, bot.z];
  const { yaw } = anglesTo(centre, towards);
  const { forward, right } = viewBasis(yaw, 0);
  const at = add(add(centre, forward, BOTS.muzzle.ahead), right, BOTS.muzzle.right);
  return clear(centre, at, BOXES) ? at : centre;
}

export function spreadDirection(dir, random) {
  const around = random() * Math.PI * 2;
  const off = Math.sqrt(random()) * BOTS.spreadDegrees * (Math.PI / 180);
  const { yaw, pitch } = anglesTo([0, 0, 0], dir);
  const { forward } = viewBasis(yaw + (Math.cos(around) * off) / Math.max(0.2, Math.cos(pitch)), pitch + Math.sin(around) * off);
  return forward;
}

function tryShot(bot, world) {
  const { player } = world;
  const chest = [player.x, PLAYER.chest, player.z];
  const from = muzzleOf(bot, chest);
  if (!clear(from, chest, BOXES)) return;
  const lead = world.random() * BOTS.leadMost;
  const flight = length(minus(chest, from)) / BOTS.bulletSpeed;
  // In world time, which is what the bullet flies in; the player's own speed is per real second.
  const at = add(chest, [player.vx / world.rate, 0, player.vz / world.rate], flight * lead);
  world.shoot(bot.id, from, spreadDirection(unit(minus(at, from)), world.random), BOTS.bulletSpeed);
}

function walk(bot, world, dt) {
  const [x, z] = PLACES[bot.place];
  const far = Math.hypot(x - bot.x, z - bot.z);
  const stride = BOTS.speed * dt;
  if (far > stride) {
    bot.facing = Math.atan2(-(x - bot.x), -(z - bot.z));
    bot.x += ((x - bot.x) / far) * stride;
    bot.z += ((z - bot.z) / far) * stride;
    return;
  }
  bot.x = x;
  bot.z = z;
  if (!sees(x, z, world.player)) return choosePlace(bot, world);
  bot.state = 'aim';
  bot.timer = BOTS.aim;
  world.emit('aim', { bot: bot.id });
}

export function updateBot(bot, world, dt) {
  if (bot.state === 'walk') return walk(bot, world, dt);
  if (bot.state === 'aim') bot.facing = anglesTo([bot.x, 0, bot.z], [world.player.x, 0, world.player.z]).yaw;
  bot.timer -= dt;
  if (bot.timer > 0) return;
  if (bot.state === 'aim') {
    if (sees(bot.x, bot.z, world.player)) tryShot(bot, world);
    bot.state = 'wait';
    bot.timer = between(world.random, BOTS.waitLeast, BOTS.waitMost);
  } else choosePlace(bot, world);
}

export function restFor(bot, random) {
  bot.state = 'wait';
  bot.timer = between(random, BOTS.waitLeast, BOTS.waitMost);
}
