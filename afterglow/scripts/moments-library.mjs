import { titleView } from '../src/picture/title.js';
import { PLAYER, STEP } from '../src/sim/feel.js';
import { clear } from '../src/sim/geometry.js';
import { READING_ROOM as ROOM } from '../src/sim/levels/reading-room.js';
import { record } from './fights.mjs';
import { lookingAt, traced } from './moments.mjs';

const PILOTS = 30;
const EYE = PLAYER.eye;

const solids = (stacks) => [...ROOM.boxes, ...stacks].filter((box) => box.kind !== 'glass' && box.kind !== 'floor');
const inside = (x, z) => x > -8.6 && x < 8.6 && z > -3.2 && z < 6.2;
const free = (x, y, z, boxes) => !boxes.some((box) => [x, y, z].every((v, k) => v > box.min[k] - 0.2 && v < box.max[k] + 0.2));

function standAt(target, far, eye, boxes) {
  for (let k = 0; k < 24; k++) {
    const angle = (k / 24) * Math.PI * 2;
    const at = [target[0] + Math.sin(angle) * far, eye, target[2] + Math.cos(angle) * far];
    if (inside(at[0], at[2]) && free(...at, boxes) && clear(at, target, boxes)) return at;
  }
  return null;
}

export function findLibraryMoments() {
  const runs = [];
  for (let pilot = 1; pilot <= PILOTS && runs.length < 8; pilot++) {
    const run = record(pilot, undefined, ROOM);
    if (run.over === 'won') runs.push(traced(run, ROOM));
  }
  if (!runs.length) throw new Error('No made-up player won a fight of the reading room. Run npm test: the fight itself is off.');
  const [run] = runs;
  const { inputs, events, rows } = run;
  const rowAt = (source, time) => source.rows.find((row) => row.time >= time) ?? source.rows.at(-1);
  const at = (row, view = {}, source = run) => ({ inputs: source.inputs, step: row.step, view });
  const still = (camera, view = {}) => ({ inputs, step: 0, view: { camera, armed: false, ...view } });
  const find = (test) => {
    for (const source of runs) {
      const event = source.events.find((each) => test(each, source));
      if (event) return { source, event };
    }
    return null;
  };

  const stills = {};
  stills.start = { inputs, step: 0, view: { camera: titleView(0, ROOM), mode: 'start', armed: false } };
  stills.first = { inputs, step: 0, view: {} };
  stills.net = still(lookingAt([-8.3, 2.5, 5.1], [2, 0.2, -0.6]));
  stills.aisle = still(lookingAt([-8.4, EYE, 1.3], [8, 1.1, 1.35]));
  stills.east = still(lookingAt([8.4, EYE, 3.6], [-8, 1.1, 2.4]));

  const gap = find((event, source) => {
    if (event.type !== 'aim') return false;
    const row = rowAt(source, event.time + 0.33);
    const bot = row.bots[event.bot];
    const { x, z } = row.player;
    return bot.alive && bot.state === 'aim' && bot.z < -0.1 && bot.z > -3.3 && z > 0.6 && clear([x, EYE, z], [bot.x, 1.3, bot.z], solids([]));
  });
  if (gap) {
    const row = rowAt(gap.source, gap.event.time + 0.33);
    const bot = row.bots[gap.event.bot];
    stills.gap = at(row, { camera: lookingAt([row.player.x, EYE, row.player.z], [bot.x, 1.25, bot.z]), armed: false }, gap.source);
  }

  const turn = events.find((event) => event.type === 'turn');
  const open = events.find((event) => event.type === 'open');
  const fromDesk = lookingAt([-1.9, EYE, -0.8], [0.4, 1.4, -3.6]);
  stills.shut = still(fromDesk);
  stills.rolling = at(rowAt(run, turn.time + 1.2), { camera: fromDesk, armed: false });
  stills.open = at(rowAt(run, open.time + 0.7), { camera: fromDesk, armed: false });
  stills.through = at(rowAt(run, turn.time + 1.4), { camera: lookingAt([-3.6, EYE, 2.1], [-2.7, 1.25, -3.6]), armed: false });
  stills.corridor = at(rowAt(run, open.time + 0.9), { camera: lookingAt([-1.7, EYE, -3.75], [-2.6, 1.1, -8]), armed: false });

  const boxes = solids(ROOM.moving(0));
  for (const source of runs) {
    for (const fall of source.events.filter((event) => event.type === 'fall' && event.by === 'bullet' && inside(event.at[0], event.at[2]))) {
      const target = [fall.at[0] + fall.dir[0] * 0.5, 0.85, fall.at[2] + fall.dir[2] * 0.5];
      const place = standAt(target, 2.4, EYE, boxes);
      if (!place || stills.hit030) continue;
      stills.hit030 = { inputs: source.inputs, step: rowAt(source, fall.time).step, view: { camera: lookingAt(place, target), time: fall.time + 0.3, armed: false } };
    }
  }

  const paged = find((event) => event.type === 'end' && event.on === 'wall' && event.kind === 'books' && inside(event.at[0], event.at[2]));
  if (paged) {
    const hit = paged.event;
    const place = [hit.at[0] + hit.normal[0] * 1.3 + 0.5, Math.min(1.75, hit.at[1] + 0.35), hit.at[2] + hit.normal[2] * 1.3];
    stills.pages = at(rowAt(paged.source, hit.time + 0.7), { camera: lookingAt(place, hit.at), armed: false }, paged.source);
  }

  const thrown = find((event) => event.type === 'throw' && event.item === 'book');
  if (thrown) stills.bookair = { inputs: thrown.source.inputs, step: thrown.event.step + 14, view: {} };

  const lying = rows.find((row) => row.guns.some((gun) => gun.state === 'lie' && gun.at[1] < 0.2 && inside(gun.at[0], gun.at[2])));
  if (lying) {
    const gun = lying.guns.find((each) => each.state === 'lie' && each.at[1] < 0.2 && inside(each.at[0], each.at[2]));
    const place = standAt(gun.at, 1.5, EYE, boxes);
    if (place) stills.lying = at(lying, { camera: lookingAt(place, gun.at), armed: false });
  }
  stills.desk = still(lookingAt([-5.1, 1.75, 0.1], [-7.1, 0.9, -1.3]));
  stills.globe = still(lookingAt([4.5, EYE, 0.05], [6.2, 0.95, -1.15]));
  stills.tables = still(lookingAt([-1.4, EYE, 5.9], [-4, 0.6, 4.4]));

  stills.won = { replay: true, inputs, clock: inputs.length * STEP, mode: 'after' };
  stills.page = { inputs, step: 0, view: { mode: 'page', armed: true } };

  const last = rows.at(-1);
  const after = { time: last.time + 0.1 };
  const bench = [
    { name: 'from the start place', inputs, step: last.step, view: after },
    { name: 'across the whole room', inputs, step: last.step, view: { ...after, camera: lookingAt([-8.3, 2.5, 5.1], [2, 0.2, -2]) } },
  ];
  return { stills, strips: {}, bench };
}
