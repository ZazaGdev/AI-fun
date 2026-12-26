import { titleView } from '../src/picture/title.js';
import { SEED, STEP } from '../src/sim/feel.js';
import { clear } from '../src/sim/geometry.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { quickLoss, record } from './fights.mjs';

const PILOTS = 30;

function traced(run) {
  const fight = createFight(FIRST_TRAIN, SEED);
  const events = [...fight.events];
  const rows = [];
  run.inputs.forEach((input, i) => {
    for (const event of fight.step(input)) events.push(event);
    rows.push({
      step: i + 1,
      time: fight.time,
      player: { x: fight.player.x, z: fight.player.z },
      bots: fight.bots.map((bot) => ({ x: bot.x, z: bot.z, state: bot.state, facing: bot.facing, alive: bot.alive })),
      bullets: fight.bullets.length,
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

export function findMoments() {
  const runs = [];
  let chosen = null;
  for (let pilot = 1; pilot <= PILOTS; pilot++) {
    const run = record(pilot);
    if (run.over !== 'won') continue;
    const full = traced(run);
    const doors = full.events.find((event) => event.type === 'doors');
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

function momentsOf(run, others) {
  const { inputs, events, rows } = run;
  const rowAt = (time) => rows.find((row) => row.time >= time) ?? rows[rows.length - 1];
  const at = (row, view = {}) => ({ inputs, step: row.step, view });
  const bare = { mode: 'none', armed: false };
  const stills = {};

  stills.start = { inputs, step: 0, view: { camera: titleView(0), ...bare } };
  stills.first = { inputs, step: 0, view: {} };
  stills.west = { inputs, step: 0, view: { camera: { x: 11.5, z: -2.95, eye: 1.62, yaw: Math.PI / 2, pitch: -0.04 } } };
  stills.east = { inputs, step: 0, view: { camera: { x: -11.8, z: 3, eye: 1.62, yaw: -Math.PI / 2, pitch: -0.04 } } };
  stills.kiosk = { inputs, step: 0, view: { camera: lookingAt([-4.3, 1.62, 3.1], [-5.6, 1.35, 1.1]) } };
  stills.above = { inputs, step: 0, view: { camera: lookingAt([-9, 19, 17], [0, 0, -1]), ...bare } };
  stills.wide = { inputs, step: 0, view: { camera: lookingAt([-17, 3.4, 9], [0, 1.6, -2]), ...bare } };

  const train = events.find((event) => event.type === 'train');
  const doors = events.find((event) => event.type === 'doors');
  const coming = lookingAt([5.5, 1.62, 1.8], [-6, 1.4, -5]);
  stills.train = at(rowAt(train.time + 1.35), { camera: coming });
  stills.doors = at(rowAt(doors.time + 0.9), { camera: { x: 0.2, z: 3.6, eye: 1.7, yaw: 0, pitch: -0.03 } });
  stills.door = at(rowAt(doors.time + 0.9), { camera: lookingAt([-4.6, 1.62, -1.2], [-2.3, 1.2, -5]) });

  for (const event of events.filter((each) => each.type === 'aim')) {
    const row = rowAt(event.time + 0.33);
    const bot = row.bots[event.bot];
    if (!bot.alive || bot.state !== 'aim' || !onPlatform(bot.x, bot.z) || Math.abs(bot.x) > 10) continue;
    const toPlayer = Math.atan2(row.player.x - bot.x, row.player.z - bot.z);
    const target = [bot.x, 1.05, bot.z];
    const side = standAt(target, 2.5, toPlayer, 1.55, [0.6, -0.6, 0.9, -0.9]);
    const front = standAt(target, 2.5, toPlayer, 1.55, [0.12, -0.12]);
    if (!side || !front) continue;
    stills.aim = at(row, { camera: lookingAt(side, target) });
    stills.aimfront = at(row, { camera: lookingAt(front, target) });
    break;
  }

  const falls = events.filter((event) => event.type === 'fall' && event.by === 'bullet');
  const open = falls.map((fall) => {
    const row = rowAt(fall.time);
    const target = [fall.at[0] + fall.dir[0] * 0.6, 0.85, fall.at[2] + fall.dir[2] * 0.6];
    const sideWay = Math.atan2(-fall.dir[2], fall.dir[0]);
    const place = onPlatform(fall.at[0], fall.at[2]) ? standAt(target, 3, sideWay, 1.62) : null;
    return place && { fall, row, camera: lookingAt(place, target), room: 4 - Math.abs(fall.at[2]) };
  }).filter(Boolean).sort((a, b) => b.room - a.room)[0];
  const hitAt = (later) => at(open.row, { camera: open.camera, time: open.fall.time + later });
  stills.hit005 = hitAt(0.05);
  stills.hit030 = hitAt(0.3);
  stills.hitrest = hitAt(3.5);
  stills.hitplayer = at(open.row, { time: open.fall.time + 0.1 });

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

  const lying = [...rows].reverse().find((row) => row.guns.some((gun) => gun.state === 'lie' && onPlatform(gun.at[0], gun.at[2]) && gun.at[1] < 0.2));
  if (lying) {
    const gun = lying.guns.find((each) => each.state === 'lie' && onPlatform(each.at[0], each.at[2]) && each.at[1] < 0.2);
    const place = standAt(gun.at, 1.9, 0, 1.62);
    if (place) stills.gunfloor = at(lying, { camera: lookingAt(place, gun.at) });
  }

  stills.replay = { replay: true, inputs, clock: open.fall.time + 0.12 };

  const loss = quickLoss();
  stills.washed = { inputs: loss.inputs, step: loss.inputs.length, view: { cold: 0.3, mode: 'dead' } };
  stills.dead = { inputs: loss.inputs, step: loss.inputs.length, view: { cold: 1, mode: 'dead' } };

  const strips = {};
  strips.striphit = [0, 0.03, 0.08, 0.15, 0.28, 0.5, 0.9, 2.5].map(hitAt);
  strips.stripthrown = [0.02, 0.06, 0.12, 0.2].map((later) => at(open.row, { time: open.fall.time + later }));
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
