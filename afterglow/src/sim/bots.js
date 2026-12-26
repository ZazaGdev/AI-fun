import { BOTS, PLAYER } from './feel.js';
import { add, anglesTo, clear, length, minus, segmentBox, unit, viewBasis } from './geometry.js';

// The chest when it can be seen and else the head, so that a low wall covers the body and no more.
export function aimAt(from, player, boxes) {
  for (const height of [PLAYER.chest, PLAYER.head]) {
    const target = [player.x, height, player.z];
    if (clear(from, target, boxes)) return target;
  }
  return null;
}

export const sees = (x, z, player, boxes) => aimAt([x, BOTS.eye, z], player, boxes) !== null;

function between(random, least, most) {
  return least + (most - least) * random();
}

export function createBot(id, [x, z], place) {
  return { id, x, z, wasX: x, wasZ: z, facing: 0, state: 'walk', timer: 0, place, alive: true };
}

function farFromWay([x, z], [ax, az], [bx, bz]) {
  const [dx, dz] = [bx - ax, bz - az];
  const share = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * share, z - az - dz * share);
}

export function choosePlace(bot, fight) {
  const { player, links, level } = fight;
  const me = [player.x, player.z];
  const bearing = ([x, z]) => Math.atan2(x - player.x, z - player.z);
  const within = (aisle, [x, z]) => x >= aisle.minX && x <= aisle.maxX && z >= aisle.minZ && z <= aisle.maxZ;
  const aisle = level.aisles?.find((each) => within(each, me));
  // One who is not seen may not come into the player's aisle, or he would be on them without warning.
  const barred = aisle && !sees(bot.x, bot.z, player, fight.boxes) ? aisle : null;
  const others = fight.bots.filter((other) => other !== bot && other.alive && other.state !== 'stand').map((other) => level.places[other.place]);
  const sight = new Map();
  const seesFrom = (name) => {
    if (!sight.has(name)) sight.set(name, sees(...level.places[name], player, fight.boxes));
    return sight.get(name);
  };
  let best = null;
  for (const name of links[bot.place]) {
    const at = level.places[name];
    if (barred && within(barred, at)) continue;
    let apart = 6;
    let around = Math.PI;
    for (const other of others) {
      apart = Math.min(apart, Math.hypot(at[0] - other[0], at[1] - other[1]));
      const gap = bearing(at) - bearing(other);
      around = Math.min(around, Math.abs(Math.atan2(Math.sin(gap), Math.cos(gap))));
    }
    const near = Math.hypot(at[0] - player.x, at[1] - player.z) < 2.5 ? 2 : 0;
    const through = farFromWay(me, [bot.x, bot.z], at) < 1.2 ? 1 : 0;
    // A place one step short of a sight counts too, or a hidden player would never be looked for.
    // Among many shelves the way to a sight is often longer than one step, and a search one step deep leaves a hidden player alone for seconds.
    const view = seesFrom(name) ? 2 : links[name].some(seesFrom) ? 0.8 : level.search > 1 && links[name].some((next) => links[next].some(seesFrom)) ? 0.4 : 0;
    const score = view + apart * 0.25 + (around / Math.PI) * 1.5 - near - through + fight.random() * 1.5;
    if (best === null || score > best.score) best = { name, score };
  }
  if (!best) return restFor(bot, fight.random);
  bot.place = best.name;
  bot.state = 'walk';
}

export function muzzleOf(bot, towards, boxes) {
  const centre = [bot.x, BOTS.hand, bot.z];
  const { yaw } = anglesTo(centre, towards);
  const { forward, right } = viewBasis(yaw, 0);
  const at = add(add(centre, forward, BOTS.muzzle.ahead), right, BOTS.muzzle.right);
  return clear(centre, at, boxes) ? at : centre;
}

export function spreadDirection(dir, random) {
  const around = random() * Math.PI * 2;
  const off = Math.sqrt(random()) * BOTS.spreadDegrees * (Math.PI / 180);
  const { yaw, pitch } = anglesTo([0, 0, 0], dir);
  const { forward } = viewBasis(yaw + (Math.cos(around) * off) / Math.max(0.2, Math.cos(pitch)), pitch + Math.sin(around) * off);
  return forward;
}

function tryShot(bot, fight) {
  const { player } = fight;
  const from = muzzleOf(bot, [player.x, PLAYER.chest, player.z], fight.boxes);
  const target = aimAt(from, player, fight.boxes);
  // Through a gap also at where the player was: one step to the side hides them, and nobody would ever fire through a shelf.
  if (!target && bot.mark) fight.shoot(bot.id, from, spreadDirection(unit(minus(bot.mark, from)), fight.random), BOTS.bulletSpeed);
  if (!target) return;
  const lead = fight.random() * BOTS.leadMost;
  const flight = length(minus(target, from)) / BOTS.bulletSpeed;
  // In world time, which is what the bullet flies in; the player's own speed is per real second.
  const at = add(target, [player.vx / fight.rate, 0, player.vz / fight.rate], flight * lead);
  fight.shoot(bot.id, from, spreadDirection(unit(minus(at, from)), fight.random), BOTS.bulletSpeed);
}

function aim(bot, fight) {
  bot.state = 'aim';
  bot.timer = BOTS.aim;
  fight.emit('aim', { bot: bot.id });
}

// Only where a level has shelves: their gaps hardly ever lie on the line between a place and the player, so bots who fire from
// places alone would never use one.
function atGap(bot, fight, dt) {
  const { player, level } = fight;
  if (!level.shelfRows) return false;
  bot.look = (bot.look ?? 0) - dt;
  if (bot.look > 0) return false;
  bot.look = BOTS.gapLook;
  const from = muzzleOf(bot, [player.x, PLAYER.chest, player.z], fight.boxes);
  const target = aimAt(from, player, fight.boxes);
  if (!target || !level.shelfRows.some((row) => segmentBox(from, target, row) !== null)) return false;
  bot.look = BOTS.gapEvery;
  bot.mark = target;
  return true;
}

function walk(bot, fight, dt) {
  const [x, z] = fight.level.places[bot.place];
  const far = Math.hypot(x - bot.x, z - bot.z);
  const stride = BOTS.speed * dt;
  if (far > stride) {
    bot.facing = Math.atan2(-(x - bot.x), -(z - bot.z));
    bot.x += ((x - bot.x) / far) * stride;
    bot.z += ((z - bot.z) / far) * stride;
    if (atGap(bot, fight, dt)) aim(bot, fight);
    return;
  }
  bot.x = x;
  bot.z = z;
  if (!sees(x, z, fight.player, fight.boxes)) return choosePlace(bot, fight);
  aim(bot, fight);
}

const onItsWay = (bot, [x, z]) => Math.hypot(x - bot.x, z - bot.z) > 1e-6;

export function updateBot(bot, fight, dt) {
  if (bot.state === 'walk') return walk(bot, fight, dt);
  const towards = () => anglesTo([bot.x, 0, bot.z], [fight.player.x, 0, fight.player.z]).yaw;
  if (bot.state === 'aim') bot.facing = towards();
  bot.timer -= dt;
  if (bot.timer > 0) return;
  if (bot.state === 'stand') {
    bot.state = 'walk';
  } else if (bot.state === 'aim') {
    if (bot.mark || sees(bot.x, bot.z, fight.player, fight.boxes)) tryShot(bot, fight);
    bot.mark = null;
    restFor(bot, fight.random);
  } else if (fight.level.shelfRows && onItsWay(bot, fight.level.places[bot.place])) {
    // One who stopped at a gap goes on to where it was going: only from a place are the ways known to be free.
    bot.state = 'walk';
  } else choosePlace(bot, fight);
}

export function restFor(bot, random) {
  bot.state = 'wait';
  bot.timer = between(random, BOTS.waitLeast, BOTS.waitMost);
}
