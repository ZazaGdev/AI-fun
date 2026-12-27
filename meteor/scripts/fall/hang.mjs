// Judged on the places the run ended with and on the real shapes, so it does not take the engine's word for what holds.
import { nearPairs } from './overlap.mjs';
import { overGround, posed, rotate, standingPosed } from './posed.mjs';

const REACH = 0.03;
// The fall file keeps places to 1/512 m and turns to 10 bits, which can open a gap by this much between two faces that
// held in the run. A check on the file's places has to give that as `slack`.
export const ROUNDED = 0.005;
// Less upward than this and a contact is a lean against a side, which holds nothing up.
const UPWARD = 0.15;

export const lastPose = (body, way) => (way?.length ? [way.at(-7), way.at(-6), way.at(-5), way.at(-4), way.at(-3), way.at(-2), way.at(-1)] : [...body.at, 0, 0, 0, 1]);

export function ridesOn(body, pose, hostPose) {
  const q = hostPose.slice(3);
  const off = rotate(q, body.at.map((v, k) => v - body.host.at[k]));
  return Math.hypot(...off.map((v, k) => hostPose[k] + v - pose[k])) < REACH;
}

function placed(scene, ways) {
  const { bodies, standing } = scene;
  const poses = bodies.map((body) => lastPose(body, ways.get(body)));
  return { poses, items: bodies.map((body, i) => posed(body.real, poses[i].slice(0, 3), poses[i].slice(3))).concat(standingPosed(standing)) };
}

// Asked in the order of the items, or the engine's rounding would depend on which of the two was reached first.
function holdsUp(items, count, from, to, reach) {
  const [i, j] = from < to ? [from, to] : [to, from];
  const a = items[i], b = items[j];
  // It may sit a little into the top of a stump, where the shortest way out is sideways and reads as a lean.
  const seated = j >= count && b.high[1] < (a.low[1] + a.high[1]) / 2;
  return a.shapes.some((one) => b.shapes.some((two) => {
    const contact = one.contactShape(a.pos, a.rot, two, b.pos, b.rot, reach);
    if (!contact || contact.distance > reach) return false;
    return from === j ? seated || contact.normal1.y < -UPWARD : contact.normal1.y > UPWARD;
  }));
}

export function hanging(scene, ways, { slack = 0 } = {}) {
  const reach = REACH + slack;
  const { bodies, ground } = scene;
  const { poses, items } = placed(scene, ways);
  const holds = items.map(() => []);
  const held = new Uint8Array(items.length).fill(1, bodies.length);
  const number = new Map(bodies.map((body, i) => [body, i]));
  const riders = bodies.map(() => []);
  // Rounding also moves a corner sideways, and off a step of the ground that is a gap of the whole step.
  const beside = slack && ((x, z) => Math.max(ground(x - slack, z), ground(x + slack, z), ground(x, z - slack), ground(x, z + slack)));
  bodies.forEach((body, i) => {
    if (body.sunk || overGround(items[i], ground) <= reach || (beside && overGround(items[i], beside) <= reach)) held[i] = 1;
    if (!body.host || !ridesOn(body, poses[i], poses[number.get(body.host)])) return;
    const host = number.get(body.host);
    riders[host].push(body);
    holds[host].push(i);
    holds[i].push(host);
  });
  const wide = items.map(({ low, high }) => ({ low: low.map((v) => v - reach / 2), high: high.map((v) => v + reach / 2) }));
  const near = items.map(() => []);
  nearPairs(wide, (i, j) => {
    if (i >= bodies.length && j >= bodies.length) return;
    near[i].push(j);
    near[j].push(i);
  });
  // Contacts are asked only from what is held toward what is not yet, or a whole town takes too long.
  const reached = [];
  for (let i = 0; i < items.length; i++) if (held[i]) reached.push(i);
  const take = (i) => {
    held[i] = 1;
    reached.push(i);
  };
  for (let k = 0; k < reached.length; k++) {
    const from = reached[k];
    for (const i of holds[from]) if (!held[i]) take(i);
    for (const i of near[from]) if (!held[i] && holdsUp(items, bodies.length, from, i, reach)) take(i);
  }
  return bodies.flatMap((body, i) => (held[i] ? [] : [{ body, above: overGround(items[i], ground), pose: poses[i], riders: riders[i] }]));
}

// How far the thing at `i` can go straight down before it meets the ground or anything that is not in `loose`.
function roomUnder(items, i, ground, loose) {
  const me = items[i];
  let room = Math.max(0, overGround(me, ground));
  const down = { x: 0, y: -1, z: 0 }, none = { x: 0, y: 0, z: 0 };
  items.forEach((other, j) => {
    if (j === i || loose.has(j)) return;
    if (other.low[0] > me.high[0] || me.low[0] > other.high[0] || other.low[2] > me.high[2] || me.low[2] > other.high[2]) return;
    if (other.low[1] > me.high[1] || other.high[1] < me.low[1] - room) return;
    for (const one of me.shapes) {
      for (const two of other.shapes) {
        // What it touches now holds nothing, or it would not be hanging: it slides past that.
        const contact = one.contactShape(me.pos, me.rot, two, other.pos, other.rot, REACH);
        if (contact && contact.distance <= REACH) continue;
        const hit = one.castShape(me.pos, me.rot, down, two, other.pos, other.rot, none, 0, room, false);
        if (hit) room = Math.min(room, hit.time_of_impact);
      }
    }
  });
  return room;
}

// The engine can keep a thing wedged between two walls, or caught on the edge of one, for as long as it runs. What it
// left like that falls here, from the time it came to a stop, straight down onto what is under it.
export function dropHanging(scene, ways, { hz, every }) {
  const number = new Map(scene.bodies.map((body, i) => [body, i]));
  let dropped = 0;
  for (let round = 0; round < 4; round++) {
    const list = hanging(scene, ways).sort((a, b) => a.above - b.above);
    if (!list.length) break;
    const { items } = placed(scene, ways);
    const loose = new Set(list.flatMap((one) => [one.body, ...one.riders]).map((body) => number.get(body)));
    let moved = 0;
    const carried = new Set(list.flatMap((one) => one.riders));
    for (const { body, pose, riders } of list) {
      // It comes down with the thing it rides on, and would leave that if it were dropped on its own as well.
      if (carried.has(body)) continue;
      const i = number.get(body);
      // What rides on it may be the lower of the two, and would be driven into the ground.
      const fall = Math.min(...[body, ...riders].map((one) => roomUnder(items, number.get(one), scene.ground, loose)));
      loose.delete(i);
      if (fall < 0.01) continue;
      for (const one of [body, ...riders]) {
        lower(ways.get(one), fall, { hz, every });
        const last = lastPose(one, ways.get(one));
        items[number.get(one)] = posed(one.real, last.slice(0, 3), last.slice(3));
        loose.delete(number.get(one));
      }
      moved++;    }
    dropped += moved;
    if (!moved) break;
  }
  return dropped;
}

function lower(way, fall, { hz, every }) {
  if (!way?.length) return;
  const end = way.slice(-8);
  let k = way.length - 8;
  while (k >= 8 && Math.hypot(way[k - 7] - end[1], way[k - 6] - end[2], way[k - 5] - end[3]) < REACH) k -= 8;
  const [from, , y] = way.slice(k, k + 3);
  way.length = k + 8;
  for (let step = from + every; ; step += every) {
    const down = Math.min(fall, 4.905 * ((step - from) / hz) ** 2);
    way.push(step, end[1], y - down, ...end.slice(3));
    if (down >= fall) break;
  }
}
