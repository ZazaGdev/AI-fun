import { BOTS, GUN, PLAYER } from './feel.js';
import { add, hitBoxes, minus, segmentBox, sweptCapsule, unit } from './geometry.js';
import { nearestFree } from './level.js';
import { aimShot, eyeOf } from './player.js';

export function createGun(id, rounds, at, kind = 'gun') {
  return { id, kind, rounds, state: 'lie', at: [...at], from: [...at], v: [0, 0, 0], age: 0, lasts: 0, spot: null, bumped: false };
}

const onWay = (gun, age) => [
  gun.from[0] + gun.v[0] * age,
  gun.from[1] + gun.v[1] * age - (GUN.gravity / 2) * age * age,
  gun.from[2] + gun.v[2] * age,
];

function fallTo(gun, from, rise, [x, z]) {
  // From below the floor, off the track, it has to come up again first.
  const vy = Math.max(rise, Math.sqrt(2 * GUN.gravity * Math.max(0, 0.6 - from[1])));
  const lasts = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * GUN.gravity * (from[1] - GUN.rest)))) / GUN.gravity;
  Object.assign(gun, { state: 'fall', from: [...from], at: [...from], v: [(x - from[0]) / lasts, vy, (z - from[2]) / lasts], age: 0, lasts, spot: [x, z] });
}

const stopping = (boxes) => boxes.filter((each) => each.kind !== 'floor');

function wayClear(gun, boxes) {
  let last = gun.from;
  for (let k = 1; k <= 24; k++) {
    const next = onWay(gun, (gun.lasts * k) / 24);
    if (boxes.some((each) => segmentBox(last, next, each, GUN.rest) !== null)) return false;
    last = next;
  }
  return true;
}

// Once a turn that stands in the room has set off, what it hides is sure to open, so a gun may come down behind it.
const behind = (fight) => !!fight.level.turn.there && fight.turnAt !== null;

const freeNear = (fight, x, z) => nearestFree(fight.level, x, z, behind(fight));

export function dropFromBot(fight, bot) {
  const { player } = fight;
  const gun = createGun(fight.gunIds++, GUN.dropped, [bot.x, BOTS.hand, bot.z]);
  const from = [...gun.at];
  const far = Math.hypot(player.x - bot.x, player.z - bot.z) || 1;
  const reach = Math.min(GUN.share * far, GUN.most);
  const [ux, uz] = [(player.x - bot.x) / far, (player.z - bot.z) / far];
  const boxes = stopping(fight.boxes);
  const fits = () => Math.hypot(gun.spot[0] - bot.x, gun.spot[1] - bot.z) <= GUN.most && wayClear(gun, boxes);
  const found = [1, 0.7, 0.4, 0.15].some((scale) => [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.7, -1.7].some((turn) => {
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const spot = freeNear(fight, bot.x + (ux * cos - uz * sin) * reach * scale, bot.z + (ux * sin + uz * cos) * reach * scale);
    fallTo(gun, from, GUN.rise, spot);
    return fits();
  }));
  if (!found) fallTo(gun, from, GUN.rise, freeNear(fight, bot.x, bot.z));
  fight.guns.push(gun);
  fight.emit('drop', { gun: gun.id, item: gun.kind, bot: bot.id, at: from, velocity: [...gun.v], lasts: gun.lasts });
}

// The middle of the gun goes a radius short of every surface near the point, so that it gets there also at a slant or into a corner.
function roomFor(point, normal, boxes) {
  if (!normal) return point;
  const gap = GUN.radius + 0.001;
  const at = add(point, normal, gap);
  for (const { min, max } of boxes) {
    if (!at.every((value, axis) => value > min[axis] - gap && value < max[axis] + gap)) continue;
    let least = null;
    for (let axis = 0; axis < 3; axis++) {
      for (const face of [min[axis] - gap, max[axis] + gap]) {
        const move = Math.abs(face - at[axis]);
        if (!least || move < least.move) least = { axis, face, move };
      }
    }
    at[least.axis] = least.face;
  }
  return at;
}

export function throwGun(fight) {
  const { player } = fight;
  const aim = aimShot(player, fight.bots, fight.boxes);
  const gun = createGun(fight.gunIds++, player.held.rounds, aim.from, player.held.kind);
  const target = roomFor(aim.point, aim.normal, fight.boxes);
  const eye = eyeOf(player);
  if (hitBoxes(eye, gun.at, fight.boxes, GUN.radius)) gun.at = eye;
  const dir = unit(minus(target, gun.at));
  Object.assign(gun, { state: 'throw', from: [...gun.at], v: dir.map((each) => each * GUN.speed) });
  player.held = null;
  fight.guns.push(gun);
  fight.emit('throw', { gun: gun.id, item: gun.kind, from: [...gun.at], dir, speed: GUN.speed, rounds: gun.rounds });
}

function loose(fight, gun, at, away, rise, kind) {
  const spot = freeNear(fight, at[0] + away[0] * 0.5, at[2] + away[2] * 0.5);
  fallTo(gun, at, rise, spot);
  gun.bumped = false;
  fight.emit('drop', { gun: gun.id, item: gun.kind, bot: null, at: [...at], velocity: [...gun.v], lasts: gun.lasts, kind });
}

function fly(fight, gun, dt) {
  gun.age += dt;
  if (gun.age > GUN.straight) gun.v[1] -= GUN.gravity * dt;
  const next = add(gun.at, gun.v, dt);
  const wall = hitBoxes(gun.at, next, fight.boxes, GUN.radius);
  let t = wall?.t ?? null;
  let struck = null;
  for (const bot of fight.bots) {
    if (!bot.alive) continue;
    const hit = sweptCapsule(gun.at, next, [bot.wasX, bot.wasZ], [bot.x, bot.z], BOTS.radius + GUN.radius, BOTS.height + GUN.radius);
    if (hit !== null && (t === null || hit < t)) [t, struck] = [hit, bot];
  }
  if (t === null) {
    gun.at = next;
    // Thrown out over the city: it comes back, or it would be lost.
    if (gun.age > 2 || next[1] < -2) loose(fight, gun, next, [0, 0, 0], 2, 'air');
    return;
  }
  const dir = unit(gun.v);
  gun.at = add(gun.at, gun.v, dt * t);
  const back = add(gun.at, dir, -0.01);
  if (struck) {
    fight.fell(struck, { by: 'gun', at: [...gun.at], dir, speed: GUN.speed });
    loose(fight, gun, back, dir.map((each) => -each), 1.5, 'bot');
  } else loose(fight, gun, back, wall.normal, 1.2, wall.box.kind);
}

function fall(fight, gun, dt) {
  gun.age += dt;
  if (gun.age >= gun.lasts) {
    Object.assign(gun, { state: 'lie', at: [gun.spot[0], GUN.rest, gun.spot[1]] });
    fight.emit('land', { gun: gun.id, item: gun.kind, at: [...gun.at] });
    return;
  }
  const next = onWay(gun, gun.age);
  const wall = gun.bumped ? null : hitBoxes(gun.at, next, stopping(fight.boxes), GUN.rest);
  if (wall && wall.t > 0) {
    const at = add(gun.at, minus(next, gun.at), wall.t * 0.95);
    fallTo(gun, at, 0, freeNear(fight, at[0] + wall.normal[0] * 0.35, at[2] + wall.normal[2] * 0.35));
    gun.bumped = true;
    return;
  }
  gun.at = next;
}

export function stepGuns(fight, dt) {
  // A copy, because a gun that breaks a bot adds the bot's own to the list.
  for (const gun of [...fight.guns]) {
    if (gun.state === 'throw') fly(fight, gun, dt);
    else if (gun.state === 'fall') fall(fight, gun, dt);
  }
}

export function takeGun(fight) {
  const { player } = fight;
  if (player.held || player.dead) return;
  let best = null;
  for (const gun of fight.guns) {
    if (gun.state === 'throw' || gun.at[1] >= GUN.reachHeight) continue;
    const far = Math.hypot(gun.at[0] - player.x, gun.at[2] - player.z);
    if (far > GUN.reach) continue;
    const better = !best || (gun.rounds > 0) > (best.gun.rounds > 0) || ((gun.rounds > 0) === (best.gun.rounds > 0) && far < best.far);
    if (better) best = { gun, far };
  }
  if (!best) return;
  const { gun } = best;
  fight.guns.splice(fight.guns.indexOf(gun), 1);
  player.held = { kind: gun.kind, rounds: gun.rounds };
  player.cooldown = Math.min(player.cooldown, PLAYER.reload / 2);
  fight.emit('take', { gun: gun.id, item: gun.kind, rounds: gun.rounds, at: [...gun.at], air: gun.state === 'fall' });
}
