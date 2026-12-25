import { BOTS, PLAYER, STEP } from '../src/sim/feel.js';
import { add, anglesTo, clear, length, minus, viewBasis } from '../src/sim/geometry.js';
import { eyeOf } from '../src/sim/player.js';
import { createRandom } from '../src/sim/random.js';
import { BOXES, PLACES, LINKS } from '../src/sim/room.js';

export const HABITS = {
  lookEvery: 0.08,
  wobbleDegrees: 2.5,
  notices: 0.6,
  berth: 0.45,
  foresight: 0.6,
  fieldDegrees: 100,
  turnDegrees: 150,
};

const radians = (degrees) => degrees * (Math.PI / 180);
const around = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createAutopilot(seed = 1, habits = HABITS) {
  const random = createRandom(seed);
  const noticed = new Map();
  let yaw = 0;
  let pitch = 0;
  let wobble = [0, 0];
  let looked = -1;
  let goal = 'south';

  const visible = (eye, at) => clear(eye, at, BOXES);
  const inView = (eye, at) => Math.abs(around(anglesTo(eye, at).yaw - yaw)) < radians(habits.fieldDegrees) / 2;

  function threat(fight) {
    const { player } = fight;
    const eye = eyeOf(player);
    let worst = null;
    for (const bullet of fight.bullets) {
      if (bullet.by === 'player' || !visible(eye, bullet.at)) continue;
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

  function roomy(player, x, z) {
    return visible([player.x, 1, player.z], [player.x + x * 0.9, 1, player.z + z * 0.9]);
  }

  function walkTo(player, x, z) {
    const long = Math.hypot(x, z) || 1;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    return { forward: (-sin * x - cos * z) / long, strafe: (cos * x - sin * z) / long };
  }

  function dodge(player, bullet) {
    let sign = bullet.side >= 0 ? 1 : -1;
    if (!roomy(player, bullet.dz * sign, -bullet.dx * sign)) sign = -sign;
    return walkTo(player, bullet.dz * sign, -bullet.dx * sign);
  }

  function search(player) {
    const [x, z] = PLACES[goal];
    if (Math.hypot(x - player.x, z - player.z) < 0.6 || !visible([player.x, 1, player.z], [x, 1, z])) {
      const inSight = Object.keys(PLACES).filter((name) => name !== goal && visible([player.x, 1, player.z], [PLACES[name][0], 1, PLACES[name][1]]));
      const choice = inSight.length ? inSight : LINKS[goal];
      goal = choice[Math.floor(random() * choice.length)];
    }
    return walkTo(player, PLACES[goal][0] - player.x, PLACES[goal][1] - player.z);
  }

  function target(fight) {
    const eye = eyeOf(fight.player);
    let best = null;
    for (const bot of fight.bots) {
      if (!bot.alive) continue;
      const chest = [bot.x, 1.1, bot.z];
      if (!visible(eye, chest) || !inView(eye, chest)) continue;
      const far = length(minus(chest, eye));
      if (!best || far < best.far) best = { bot, chest, far };
    }
    return best;
  }

  function turn(wanted) {
    const most = radians(habits.turnDegrees) * STEP;
    const gap = around(wanted - yaw);
    yaw += Math.max(-most, Math.min(most, gap));
    return Math.abs(gap) <= most;
  }

  return (fight) => {
    const { player } = fight;
    if (fight.time - looked > habits.lookEvery) {
      looked = fight.time;
      const off = radians(habits.wobbleDegrees);
      wobble = [(random() * 2 - 1) * off, (random() * 2 - 1) * off];
    }
    const enemy = target(fight);
    let trigger = false;
    if (enemy) {
      const { bot, chest, far } = enemy;
      const speed = bot.state === 'walk' ? BOTS.speed : 0;
      const lead = add(chest, viewBasis(bot.facing, 0).forward, (speed * far) / PLAYER.bulletSpeed);
      const angles = anglesTo(eyeOf(player), lead);
      const onIt = turn(angles.yaw + wobble[0]);
      pitch = angles.pitch + wobble[1];
      trigger = onIt && player.cooldown <= STEP * 0.5;
    } else {
      turn(yaw + 1);
      pitch = 0;
    }
    const danger = threat(fight);
    let move = { forward: 0, strafe: 0 };
    if (danger) move = dodge(player, danger);
    else if (!enemy) move = search(player);
    else if (player.cooldown > 0) move = dodge(player, { side: Math.sin(fight.time * 3), dx: -Math.sin(yaw), dz: -Math.cos(yaw) });
    return { ...move, yaw, pitch, trigger };
  };
}

export function playOut(fight, autopilot, mostSteps = 120 * 600, mostTime = 30) {
  while (!fight.over && fight.steps < mostSteps && fight.time < mostTime) fight.step(autopilot(fight));
  return { over: fight.over, time: fight.time, real: fight.steps * STEP };
}
