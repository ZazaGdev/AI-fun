import { BOTS, GUN, PLAYER, STEP } from '../src/sim/feel.js';
import { add, anglesTo, clear, length, minus, viewBasis } from '../src/sim/geometry.js';
import { freeWay, nearestFree } from '../src/sim/level.js';
import { eyeOf } from '../src/sim/player.js';
import { createRandom } from '../src/sim/random.js';

export const HABITS = {
  lookEvery: 0.08,
  wobbleDegrees: 2.5,
  notices: 0.6,
  berth: 0.45,
  foresight: 0.6,
  fieldDegrees: 100,
  turnDegrees: 150,
  throwWithin: 9,
  keepOff: 1.8,
  patience: 2.5,
};

const radians = (degrees) => degrees * (Math.PI / 180);
const around = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const isOpen = (fight) => !!fight.level.turn.there && fight.openAt !== null;

export function createAutopilot(seed = 1, habits = HABITS) {
  const random = createRandom(seed);
  const noticed = new Map();
  let yaw = 0;
  let pitch = 0;
  let wobble = [0, 0];
  let looked = -1;
  // Asked again in every step for guns that lie still, and each answer tries hundreds of points.
  const reached = new Map();
  function standing(fight, x, z) {
    const key = `${x},${z},${isOpen(fight)}`;
    if (!reached.has(key)) reached.set(key, nearestFree(fight.level, x, z, isOpen(fight)));
    return reached.get(key);
  }

  const inView = (eye, at) => Math.abs(around(anglesTo(eye, at).yaw - yaw)) < radians(habits.fieldDegrees) / 2;

  function threat(fight) {
    const { player } = fight;
    const eye = eyeOf(player);
    let worst = null;
    for (const bullet of fight.bullets) {
      if (bullet.by === 'player' || !clear(eye, bullet.at, fight.boxes)) continue;
      if (!noticed.has(bullet.id)) {
        if (!inView(eye, bullet.at)) continue;
        noticed.set(bullet.id, random() < habits.notices);
      }
      if (!noticed.get(bullet.id)) continue;
      const [dx, , dz] = bullet.dir;
      const flat = dx * dx + dz * dz;
      const along = ((player.x - bullet.at[0]) * dx + (player.z - bullet.at[2]) * dz) / flat;
      if (along < -0.3 || along > habits.foresight * bullet.speed) continue;
      const side = ((player.x - bullet.at[0]) * dz - (player.z - bullet.at[2]) * dx) / Math.sqrt(flat);
      const height = bullet.at[1] + bullet.dir[1] * along;
      if (Math.abs(side) > habits.berth || height > PLAYER.height + 0.1 || height < 0) continue;
      if (!worst || along < worst.along) worst = { along, side, dx: dx / Math.sqrt(flat), dz: dz / Math.sqrt(flat) };
    }
    return worst;
  }

  function walk(x, z) {
    const long = Math.hypot(x, z);
    if (long < 0.05) return { forward: 0, strafe: 0 };
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    return { forward: (-sin * x - cos * z) / long, strafe: (cos * x - sin * z) / long };
  }

  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Kept, because guns that lie still are asked for in every step and working this out anew was a third of the 60 fights.
  const known = new Map();

  function farFrom(fight, goal, open) {
    const key = `${goal[0]},${goal[1]},${open}`;
    if (known.has(key)) return known.get(key);
    const { level, links } = fight;
    const names = Object.keys(level.places);
    const rest = new Map(names.filter((name) => freeWay(level, level.places[name], goal, 0.29, open)).map((name) => [name, apart(level.places[name], goal)]));
    const todo = new Set(rest.keys());
    while (todo.size) {
      let near = null;
      for (const name of todo) if (near === null || rest.get(name) < rest.get(near)) near = name;
      todo.delete(near);
      for (const other of links[near]) {
        const far = rest.get(near) + apart(level.places[near], level.places[other]);
        if (!rest.has(other) || far < rest.get(other)) {
          rest.set(other, far);
          todo.add(other);
        }
      }
    }
    known.set(key, rest);
    return rest;
  }

  function route(fight, goal) {
    const { level, player } = fight;
    const me = [player.x, player.z];
    const open = isOpen(fight);
    // Among much furniture a corner a hair too close would hide every way, and the player's body slides round it anyway.
    const near = level.hand ? 0.2 : 0.29;
    if (freeWay(level, me, goal, near, open)) return { next: goal, far: apart(me, goal) };
    let best = null;
    for (const [name, far] of farFrom(fight, goal, open)) {
      const at = level.places[name];
      if (apart(me, at) < 0.35 || !freeWay(level, me, at, near, open)) continue;
      if (!best || apart(me, at) + far < best.far) best = { next: at, far: apart(me, at) + far };
    }
    return best ?? { next: goal, far: apart(me, goal) * 2 };
  }

  function goTo(fight, goal) {
    const { next } = route(fight, goal);
    return walk(next[0] - fight.player.x, next[1] - fight.player.z);
  }

  function roomy(fight, x, z) {
    const { player, level } = fight;
    return freeWay(level, [player.x, player.z], [player.x + x * 0.7, player.z + z * 0.7], 0.25, isOpen(fight));
  }

  function dodge(fight, bullet) {
    let sign = bullet.side >= 0 ? 1 : -1;
    if (!roomy(fight, bullet.dz * sign, -bullet.dx * sign)) sign = -sign;
    return walk(bullet.dz * sign, -bullet.dx * sign);
  }

  function wanted(fight) {
    let best = null;
    for (const gun of fight.guns) {
      if (gun.state === 'throw') continue;
      const [x, z] = gun.state === 'fall' ? gun.spot : [gun.at[0], gun.at[2]];
      const goal = standing(fight, x, z);
      const cost = route(fight, goal).far + (gun.rounds ? 0 : 30);
      if (!best || cost < best.cost) best = { gun, goal, cost };
    }
    return best;
  }

  function target(fight) {
    const eye = eyeOf(fight.player);
    let best = null;
    for (const bot of fight.bots) {
      if (!bot.alive) continue;
      // Chest first, but a thrown thing sags and a counter is often in its way.
      const heights = fight.level.hand && !fight.player.held?.rounds ? [1.6, 1.15] : [1.15, 1.6];
      const at = heights.map((height) => [bot.x, height, bot.z]).find((each) => clear(eye, each, fight.boxes));
      if (!at || !inView(eye, at)) continue;
      const far = length(minus(at, eye));
      const cost = far - (bot.state === 'aim' ? 4 : 0);
      if (!best || cost < best.cost) best = { bot, at, far, cost };
    }
    return best;
  }

  // Only where the level puts things in the way: a throw into a shelf close by falls at one's feet, to be taken and thrown again without end.
  function wayForThrow(fight, at) {
    if (!fight.level.hand) return true;
    const eye = eyeOf(fight.player);
    return [-0.12, 0.12].every((off) => clear(add(eye, [off, -0.2, off]), add(at, [off, -0.2, off]), fight.boxes));
  }

  function turn(to) {
    const most = radians(habits.turnDegrees) * STEP;
    const gap = around(to - yaw);
    yaw += Math.max(-most, Math.min(most, gap));
    return Math.abs(gap) <= most;
  }

  function nearestBot(fight) {
    const { player } = fight;
    let best = null;
    for (const bot of fight.bots) {
      if (!bot.alive) continue;
      const far = Math.hypot(bot.x - player.x, bot.z - player.z);
      if (!best || far < best.far) best = { bot, far };
    }
    return best;
  }

  // Whoever is behind what has moved is waited for in front of it, stepping to and fro, and not walked in upon.
  function lookout(fight, bot) {
    const { watch, places } = fight.level;
    const heard = fight.events.findLast((event) => ['shot', 'fall', 'throw', 'in'].includes(event.type));
    if (!watch || bot.z > watch.behind || fight.time - (heard?.time ?? 0) > habits.patience) return null;
    const [first, second] = watch.places.map((name) => places[name]).sort((a, b) => Math.abs(a[0] - bot.x) - Math.abs(b[0] - bot.x));
    return Math.floor(fight.time / 1.5) % 3 === 2 ? second : first;
  }

  return (fight) => {
    const { player } = fight;
    const { held } = player;
    if (fight.time - looked > habits.lookEvery) {
      looked = fight.time;
      const off = radians(habits.wobbleDegrees);
      wobble = [(random() * 2 - 1) * off, (random() * 2 - 1) * off];
    }
    const enemy = target(fight);
    const near = nearestBot(fight);
    let trigger = false;
    if (enemy) {
      const { bot, at, far } = enemy;
      const empty = held && !held.rounds;
      const speed = bot.state === 'walk' ? BOTS.speed : 0;
      const lead = add(at, viewBasis(bot.facing, 0).forward, (speed * far) / (empty ? GUN.speed : PLAYER.bulletSpeed));
      const angles = anglesTo(eyeOf(player), lead);
      const onIt = turn(angles.yaw + wobble[0]);
      pitch = angles.pitch + wobble[1];
      if (held?.rounds) trigger = onIt && player.cooldown <= STEP * 0.5;
      else if (empty) trigger = onIt && far < habits.throwWithin && wayForThrow(fight, at);
    } else {
      turn(yaw + 1);
      pitch = 0;
    }

    const gun = held?.rounds ? null : wanted(fight);
    const roomToDrop = () => !fight.level.hand || clear(eyeOf(player), add(eyeOf(player), viewBasis(yaw, 0).forward, 3), fight.boxes);
    const drop = !!held && !held.rounds && !!gun?.gun.rounds && (!enemy || enemy.far >= habits.throwWithin) && roomToDrop();

    const danger = threat(fight);
    let move = { forward: 0, strafe: 0 };
    if (danger) move = dodge(fight, danger);
    else if (near && near.far < habits.keepOff && roomy(fight, player.x - near.bot.x, player.z - near.bot.z)) move = walk(player.x - near.bot.x, player.z - near.bot.z);
    else if (!held && gun) move = goTo(fight, gun.goal);
    else if (!enemy && near) move = goTo(fight, lookout(fight, near.bot) ?? nearestFree(fight.level, near.bot.x, near.bot.z, isOpen(fight)));
    // Nobody left to see: a person walks about, because time all but stops for one who stands.
    else if (!near) move = goTo(fight, fight.level.places[(fight.level.roam ?? ['kioskSouth', 'middle'])[Math.floor(fight.time / 2) % 2]]);
    else if (player.cooldown > 0) move = dodge(fight, { side: Math.sin(fight.time * 3), dx: -Math.sin(yaw), dz: -Math.cos(yaw) });
    return { ...move, yaw, pitch, trigger, throw: drop };
  };
}

export function playOut(fight, autopilot, mostSteps = 120 * 600, mostTime = 40) {
  while (!fight.over && fight.steps < mostSteps && fight.time < mostTime) fight.step(autopilot(fight));
  return { over: fight.over, time: fight.time, real: fight.steps * STEP };
}

const KEEPS_PACE = new Set(['shot', 'fall', 'throw', 'in']);

export function paceOf(fight) {
  let last = 0;
  let quiet = 0;
  for (const event of fight.events) {
    if (!KEEPS_PACE.has(event.type)) continue;
    quiet = Math.max(quiet, event.time - last);
    last = event.time;
  }
  return Math.max(quiet, (fight.wonAt ?? fight.time) - last);
}
