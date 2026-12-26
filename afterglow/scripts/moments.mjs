import { titleView } from '../src/picture/title.js';
import { missOf } from '../src/picture/warnings.js';
import { SEED, STEP } from '../src/sim/feel.js';
import { clear } from '../src/sim/geometry.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { quickLoss, record } from './fights.mjs';

const PILOTS = 30;

export function traced(run, level) {
  const fight = createFight(level, SEED);
  const events = [...fight.events];
  const rows = [];
  run.inputs.forEach((input, i) => {
    for (const event of fight.step(input)) events.push(event);
    rows.push({
      step: i + 1,
      time: fight.time,
      player: { x: fight.player.x, z: fight.player.z },
      bots: fight.bots.map((bot) => ({ x: bot.x, z: bot.z, state: bot.state, facing: bot.facing, alive: bot.alive })),
      bullets: fight.bullets.map((bullet) => ({ by: bullet.by, at: [...bullet.at], dir: [...bullet.dir] })),
      guns: fight.guns.map((gun) => ({ id: gun.id, state: gun.state, at: [...gun.at] })),
    });
  });
  return { ...run, events, rows };
}

export function lookingAt([x, eye, z], [tx, ty, tz]) {
  return { x, z, eye, yaw: Math.atan2(-(tx - x), -(tz - z)), pitch: Math.atan2(ty - eye, Math.hypot(tx - x, tz - z)) };
}

const solids = FIRST_TRAIN.boxes.filter((box) => box.kind !== 'glass' && box.kind !== 'floor');
const onPlatform = (x, z) => x > -12.6 && x < 12.6 && z > -3.6 && z < 3.8;
const inBox = (x, y, z) => solids.some((box) => [x, y, z].every((v, k) => v > box.min[k] - 0.2 && v < box.max[k] + 0.2));

function standAt(target, far, way, eye, turns = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2, 2.6, -2.6, Math.PI]) {
  for (const turn of turns) {
    const angle = way + turn;
    const at = [target[0] + Math.sin(angle) * far, eye, target[2] + Math.cos(angle) * far];
    if (onPlatform(at[0], at[2]) && !inBox(...at) && clear(at, target, solids)) return at;
  }
  return null;
}

export function findMoments(level = FIRST_TRAIN) {
  const runs = [];
  let chosen = null;
  for (let pilot = 1; pilot <= PILOTS; pilot++) {
    const run = record(pilot, undefined, level);
    if (run.over !== 'won') continue;
    const full = traced(run, level);
    const doors = full.events.find((event) => event.type === 'open');
    if (!doors) continue;
    const row = full.rows.find((each) => each.time >= doors.time + 0.9);
    const inDoors = row ? row.bots.filter((bot) => bot.alive && bot.z < -4).length : 0;
    const catches = full.events.filter((event) => event.type === 'take' && event.air).length;
    const score = inDoors * 10 + Math.min(catches, 2);
    runs.push({ full, score });
    if (!chosen || score > chosen.score) chosen = { full, score };
  }
  if (!chosen) throw new Error('No made-up player won a fight with the train in it. Run npm test: the fight itself is off.');
  return momentsOf(chosen.full, runs.map((each) => each.full));
}

const falls = (run) => run.events.filter((event) => event.type === 'fall' && event.by === 'bullet');

function openHit(runs) {
  let best = null;
  for (const run of runs) {
    for (const fall of falls(run)) {
      if (!onPlatform(fall.at[0], fall.at[2])) continue;
      const target = [fall.at[0] + fall.dir[0] * 0.6, 0.85, fall.at[2] + fall.dir[2] * 0.6];
      const sideWay = Math.atan2(-fall.dir[2], fall.dir[0]);
      const place = standAt(target, 2.9, sideWay, 1.62, [0, 0.3, -0.3, Math.PI, Math.PI + 0.3, Math.PI - 0.3]);
      if (!place) continue;
      const around = [];
      for (const along of [-1, 0, 1.4]) for (const y of [0.15, 1.6]) around.push([fall.at[0] + fall.dir[0] * along, y, fall.at[2] + fall.dir[2] * along]);
      const free = around.filter((point) => !inBox(...point) && clear(place, point, solids)).length;
      const score = free * 10 - Math.abs(fall.at[2]) - Math.abs(fall.at[0]) / 20;
      if (!best || score > best.score) best = { score, inputs: run.inputs, row: run.rows.find((each) => each.time >= fall.time), fall, camera: lookingAt(place, target) };
    }
  }
  if (!best) throw new Error('No bot fell to a bullet on the platform. Run npm test: the fight itself is off.');
  return best;
}

function markFrom(runs) {
  for (const run of runs) {
    for (const row of run.rows) {
      const { x, z } = row.player;
      const farOf = (bullet) => Math.hypot(bullet.at[0] - x, bullet.at[2] - z);
      const bullet = row.bullets.find((each) => each.by !== 'player' && farOf(each) > 2.5 && farOf(each) < 6 && missOf(each, x, z, FIRST_TRAIN.boxes) !== null);
      if (!bullet) continue;
      const toBullet = Math.atan2(-(bullet.at[0] - x), -(bullet.at[2] - z));
      const yaw = [1.9, -1.9].map((turn) => toBullet + turn).find((each) => clear([x, 1.62, z], [x - Math.sin(each) * 6, 1.3, z - Math.cos(each) * 6], solids));
      if (yaw === undefined) continue;
      return { inputs: run.inputs, step: row.step, view: { camera: { x, z, eye: 1.62, yaw, pitch: -0.03 }, warn: true } };
    }
  }
  return null;
}

function momentsOf(run, others) {
  const { inputs, events, rows } = run;
  const rowAt = (time) => rows.find((row) => row.time >= time) ?? rows[rows.length - 1];
  const at = (row, view = {}) => ({ inputs, step: row.step, view });
  const bare = { mode: 'none', armed: false };
  const stills = {};

  stills.start = { inputs, step: 0, view: { camera: titleView(0), mode: 'start', armed: false } };
  stills.first = { inputs, step: 0, view: {} };
  stills.west = { inputs, step: 0, view: { camera: lookingAt([8.4, 1.62, -3], [-12, 1.2, -3.1]) } };
  stills.east = { inputs, step: 0, view: { camera: { x: -11.8, z: 3, eye: 1.62, yaw: -Math.PI / 2, pitch: -0.04 } } };
  stills.kiosk = { inputs, step: 0, view: { camera: lookingAt([-4.3, 1.62, 3.1], [-5.6, 1.35, 1.1]) } };
  stills.above = { inputs, step: 0, view: { camera: lookingAt([-9, 19, 17], [0, 0, -1]), ...bare } };
  stills.wide = { inputs, step: 0, view: { camera: lookingAt([-17, 3.4, 9], [0, 1.6, -2]), ...bare } };

  const train = events.find((event) => event.type === 'turn');
  const doors = events.find((event) => event.type === 'open');
  const coming = lookingAt([8.2, 1.62, -3.1], [-8, 1.35, -4.7]);
  stills.train = at(rowAt(train.time + 1.35), { camera: coming });
  stills.doors = at(rowAt(doors.time + 0.9), { camera: { x: 0.2, z: 3.6, eye: 1.7, yaw: 0, pitch: -0.03 } });
  stills.door = at(rowAt(doors.time + 0.9), { camera: lookingAt([-4.6, 1.62, -1.2], [-2.3, 1.2, -5]) });
  stills.ride = at(rowAt(train.time + 2.4), { camera: lookingAt([-1.8, 2.3, 1.7], [-1.3, 0.9, -6.3]), armed: false });
  const inside = events.find((event) => event.type === 'in' && event.step === doors.step);
  if (inside) {
    const [x, z] = FIRST_TRAIN.doors[inside.door].inside;
    stills.glass = at(rowAt(doors.time), { camera: lookingAt([x + 0.9, 1.45, -2.6], [x, 1.3, z]), armed: false });
  }
  const west = events.find((event) => event.type === 'in' && event.door === 'west');
  if (west) {
    const end = lookingAt([-9.6, 1.62, 0.8], [-13.1, 1.2, 0]);
    const rows3 = { leavesbefore: rows[west.step - 2], leavesat: rows[west.step - 1], leaves: rowAt(west.time + 0.3) };
    for (const [name, row] of Object.entries(rows3)) stills[name] = at(row, { camera: end, armed: false });
  }

  for (const event of events.filter((each) => each.type === 'aim')) {
    const row = rowAt(event.time + 0.33);
    const bot = row.bots[event.bot];
    if (!bot.alive || bot.state !== 'aim' || !onPlatform(bot.x, bot.z) || Math.abs(bot.x) > 10) continue;
    const toPlayer = Math.atan2(row.player.x - bot.x, row.player.z - bot.z);
    const target = [bot.x, 1.05, bot.z];
    const side = standAt(target, 2.5, toPlayer, 1.55, [0.6, -0.6, 0.9, -0.9]);
    const front = standAt(target, 2.5, toPlayer, 1.55, [0.12, -0.12]);
    if (!side || !front) continue;
    stills.aim = at(row, { camera: lookingAt(side, target), armed: false });
    stills.aimfront = at(row, { camera: lookingAt(front, target), armed: false });
    break;
  }

  const open = openHit([run, ...others]);
  const hitAt = (later) => ({ inputs: open.inputs, step: open.row.step, view: { camera: open.camera, time: open.fall.time + later, armed: false } });
  stills.hit005 = hitAt(0.05);
  stills.hit030 = hitAt(0.3);
  stills.hitrest = hitAt(3.5);
  const seen = falls(run).find((fall) => {
    const row = rowAt(fall.time);
    const far = Math.hypot(fall.at[0] - row.player.x, fall.at[2] - row.player.z);
    const turn = lookingAt([row.player.x, 1.62, row.player.z], fall.at).yaw - inputs[row.step - 1].yaw;
    return far > 2.5 && far < 9 && Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.35
      && clear([row.player.x, 1.62, row.player.z], fall.at, solids) && clear([row.player.x, 1.62, row.player.z], [fall.at[0], 0.6, fall.at[2]], solids);
  }) ?? open.fall;
  stills.hitplayer = at(rowAt(seen.time), { time: seen.time + 0.12 });

  for (const source of [run, ...others]) {
    const take = source.events.find((event) => event.type === 'take' && event.air);
    if (!take) continue;
    const row = source.rows.find((each) => each.time >= take.time - 0.09);
    const gun = row.guns.find((each) => each.id === take.gun);
    if (!gun) continue;
    const aim = lookingAt([row.player.x, 1.62, row.player.z], gun.at);
    stills.gunair = { inputs: source.inputs, step: row.step, view: { camera: { ...aim, pitch: Math.max(-0.35, aim.pitch - 0.08) } } };
    break;
  }

  farthest: for (const row of rows.filter((each, i) => i % 30 === 0)) {
    for (const bot of row.bots) {
      if (!bot.alive || !onPlatform(bot.x, bot.z) || Math.abs(bot.x) < 6) continue;
      for (const z of [-3, -3.4, 3.3, 3.6, 0]) {
        const place = [-Math.sign(bot.x) * 12.2, 1.62, z];
        if (inBox(...place) || Math.abs(place[0] - bot.x) < 17.5 || !clear(place, [bot.x, 1.3, bot.z], solids)) continue;
        stills.far = at(row, { camera: lookingAt(place, [bot.x, 1.3, bot.z]), armed: false });
        break farthest;
      }
    }
  }

  const lying = [...rows].reverse().find((row) => row.guns.some((gun) => gun.state === 'lie' && onPlatform(gun.at[0], gun.at[2]) && gun.at[1] < 0.2));
  if (lying) {
    const gun = lying.guns.find((each) => each.state === 'lie' && onPlatform(each.at[0], each.at[2]) && each.at[1] < 0.2);
    const place = standAt(gun.at, 1.9, 0, 1.62);
    if (place) stills.gunfloor = at(lying, { camera: lookingAt(place, gun.at) });
  }

  stills.replay = { replay: true, inputs, clock: seen.time + 0.2 };

  const marked = markFrom([run, ...others]);
  if (marked) stills.mark = marked;
  stills.won = { replay: true, inputs, clock: inputs.length * STEP, mode: 'after' };

  const loss = quickLoss();
  const hitDown = (cold) => ({ inputs: loss.inputs, step: loss.inputs.length, view: { cold, mode: 'dead', armed: false } });
  stills.washed = hitDown(0.3);
  stills.dead = hitDown(1);

  const strips = {};
  strips.striphit = [0, 0.03, 0.08, 0.15, 0.28, 0.5, 0.9, 2.5].map(hitAt);
  for (const source of [run, ...others]) {
    const throws = source.events.filter((event) => event.type === 'throw');
    const thrown = throws.find((event) => clear(event.from, event.from.map((v, k) => v + event.dir[k] * 5), solids)
      && !throws.some((other) => other !== event && Math.abs(other.step - event.step) < 60));
    if (!thrown) continue;
    // By steps and not by world time, because the hand moves by the player's own time.
    strips.stripthrow = [1, 4, 8, 13, 19, 25, 30, 33].map((later) => ({ inputs: source.inputs, step: thrown.step + later, view: {} }));
    break;
  }
  strips.striptrain = [0.2, 0.7, 1.2, 1.7, 2.2, 2.7, 3.2, 4].map((since) => at(rowAt(train.time + since), { camera: coming }));

  walking: for (let from = 0; from < rows[rows.length - 1].time; from += 0.25) {
    const window = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => rowAt(from + k * 0.09));
    for (let i = 0; i < window[0].bots.length; i++) {
      const path = window.map((row) => row.bots[i]);
      if (!path.every((bot) => bot?.alive && bot.state === 'walk' && onPlatform(bot.x, bot.z))) continue;
      const [a, b] = [path[0], path[7]];
      const middle = [(a.x + b.x) / 2, 0.7, (a.z + b.z) / 2];
      const place = standAt(middle, 3.2, Math.atan2(-(b.z - a.z), b.x - a.x), 1.2, [0, 0.4, -0.4, Math.PI, Math.PI + 0.4]);
      if (!place || !path.every((bot) => clear(place, [bot.x, 1, bot.z], solids))) continue;
      const camera = lookingAt(place, middle);
      strips.stripwalk = window.map((row) => at(row, { camera }));
      break walking;
    }
  }

  const last = rows[rows.length - 1];
  const bench = [
    { name: 'from the start place', inputs, step: last.step, view: { time: last.time + 0.1 } },
    { name: 'along the whole station', inputs, step: last.step, view: { time: last.time + 0.1, camera: lookingAt([11.8, 1.62, 3.4], [-6, 1, -2]) } },
  ];
  return { stills, strips, bench, real: inputs.length * STEP };
}
