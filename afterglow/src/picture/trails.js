import { brightness, colourAt, HALF_LIFE } from './colours.js';

export const MOST_LINES = 16;
export const PIECES = 3;
const OLDEST = HALF_LIFE * 6;
const ENOUGH = 8;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const along = (trail, s) => [trail.from[0] + trail.dir[0] * s, trail.from[1] + trail.dir[1] * s, trail.from[2] + trail.dir[2] * s];
const alongOf = (trail, at) => dot([at[0] - trail.from[0], at[1] - trail.from[1], at[2] - trail.from[2]], trail.dir);

// Everything lasting in the picture, built from the events of a fight, so that a replay of the fight builds the same.
export function createHistory() {
  let events = null;
  let read = 0;
  let trails = new Map();
  let hits = [];
  let falls = [];
  let aimed = [];
  let fired = [];

  function clear() {
    read = 0;
    trails = new Map();
    hits = [];
    falls = [];
    aimed = [];
    fired = [];
  }

  function take(event, n, fight) {
    if (event.type === 'shot') {
      const trail = { n, id: event.id, by: event.by === 'player' ? 'player' : 'bot', from: event.from, dir: event.dir, speed: event.speed, born: event.time, length: null };
      // The opening bullet already hangs in mid-flight when the fight begins.
      const live = fight.bullets.find((bullet) => bullet.id === event.id);
      if (live) trail.born = fight.time - alongOf(trail, live.at) / trail.speed;
      trails.set(event.id, trail);
      if (event.by !== 'player') fired[event.by] = event.time;
    } else if (event.type === 'end') {
      const trail = trails.get(event.id);
      if (trail) trail.length = alongOf(trail, event.at);
      if (event.on === 'wall' && trail) hits.push({ n, at: event.at, time: event.time, dir: trail.dir, by: trail.by });
    } else if (event.type === 'fall') {
      const bot = fight.bots[event.bot];
      falls.push({ n, bot: event.bot, x: bot.x, z: bot.z, facing: bot.facing, time: event.time });
    } else if (event.type === 'aim') aimed[event.bot] = event.time;
  }

  return {
    get trails() { return trails; },
    get hits() { return hits; },
    get falls() { return falls; },
    get aimed() { return aimed; },
    get fired() { return fired; },
    read(fight) {
      if (fight.events !== events || fight.events.length < read) {
        events = fight.events;
        clear();
      }
      for (; read < events.length; read++) take(events[read], read, fight);
    },
  };
}

export function reachOf(trail, time) {
  const flown = Math.max(0, (time - trail.born) * trail.speed);
  const head = trail.length === null ? flown : Math.min(flown, trail.length);
  const tail = Math.max(0, (time - trail.born - OLDEST) * trail.speed);
  return head > tail + 0.02 ? { tail, head, flying: trail.length === null || flown < trail.length } : null;
}

export const ageAt = (trail, time, s) => time - trail.born - s / trail.speed;

export function lightOf(trail, time, reach) {
  const pieces = [];
  const long = (reach.head - reach.tail) / PIECES;
  for (let k = 0; k < PIECES; k++) {
    const colour = [0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const age = ageAt(trail, time, reach.tail + long * (k + (i + 0.5) / 4));
      // What a trail throws on the walls is a little older than what it shows, so the room gets its colour and not its white.
      const c = colourAt(trail.by, age + 0.1);
      const b = brightness(age) / 4;
      for (let j = 0; j < 3; j++) colour[j] += c[j] * b;
    }
    pieces.push(colour);
  }
  return { a: along(trail, reach.tail), b: along(trail, reach.head), pieces, long };
}

// Many trails at once would add up to a white room, so past a few of them each throws less on the walls, as an eye would adapt.
export function adaptOf(lines) {
  let total = 0;
  for (const line of lines) for (const [r, g, b] of line.pieces) total += ((r + g + b) / 3) * line.long;
  return 1 / (1 + Math.max(0, total - ENOUGH) / ENOUGH);
}

export function brightestLines(trails, time, eye) {
  const lines = [];
  for (const trail of trails.values()) {
    const reach = reachOf(trail, time);
    if (!reach) continue;
    const light = lightOf(trail, time, reach);
    const far = Math.hypot((light.a[0] + light.b[0]) / 2 - eye[0], (light.a[2] + light.b[2]) / 2 - eye[2]);
    let glow = 0;
    for (const c of light.pieces) glow += c[0] + c[1] + c[2];
    light.score = (glow * Math.min(3, light.long + 0.2)) / (1 + far * far * 0.02);
    lines.push(light);
  }
  lines.sort((a, b) => b.score - a.score);
  return lines.slice(0, MOST_LINES);
}
