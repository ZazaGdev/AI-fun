import { remainingOf, raisedAt } from './pose.js';

export const TRAIL = { long: 3.5, stays: 0.8 };

export function trailAt(trail, time) {
  const flown = (time - trail.born) * trail.speed;
  if (flown < 0) return null;
  const done = trail.length !== null && flown >= trail.length;
  const head = done ? trail.length : flown;
  const fade = done ? 1 - (time - trail.born - trail.length / trail.speed) / TRAIL.stays : 1;
  if (fade <= 0) return null;
  return { head, tail: Math.max(0, head - TRAIL.long), fade, flying: !done };
}

export const along = (trail, s) => [trail.from[0] + trail.dir[0] * s, trail.from[1] + trail.dir[1] * s, trail.from[2] + trail.dir[2] * s];

const distanceAlong = (trail, at) => (at[0] - trail.from[0]) * trail.dir[0] + (at[1] - trail.from[1]) * trail.dir[1] + (at[2] - trail.from[2]) * trail.dir[2];

// Everything lasting in the picture, built from the events of a fight, so that a replay of the fight builds the same.
export function createHistory(level) {
  let events = null;
  let read = 0;
  const history = {};

  function clear() {
    read = 0;
    Object.assign(history, { trails: new Map(), hits: [], falls: [], comings: [], aimed: [], fired: [], guns: new Map(), took: null, dead: null, stamp: (history.stamp ?? 0) + 1 });
  }

  function take(event, n, fight) {
    if (event.type === 'shot') {
      const trail = { n, id: event.id, by: event.by === 'player' ? 'player' : 'bot', from: event.from, dir: event.dir, speed: event.speed, born: event.time, length: null };
      // The opening bullet already hangs in mid-flight when the fight begins.
      const live = fight.bullets.find((bullet) => bullet.id === event.id);
      if (live && event.step === 0) trail.born = fight.time - distanceAlong(trail, live.at) / trail.speed;
      history.trails.set(event.id, trail);
      if (event.by !== 'player') history.fired[event.by] = event.time;
    } else if (event.type === 'end') {
      const trail = history.trails.get(event.id);
      if (trail) trail.length = distanceAlong(trail, event.at);
      if (event.on === 'wall' && trail) history.hits.push({ n, at: event.at, normal: event.normal, kind: event.kind, time: event.time, dir: trail.dir });
    } else if (event.type === 'fall') {
      const bot = fight.bots[event.bot];
      history.falls.push({
        n, bot: event.bot, time: event.time, at: event.at, dir: event.dir, speed: event.speed,
        x: bot.x, z: bot.z, facing: bot.facing,
        open: fight.openAt !== null && event.time >= fight.openAt,
        remaining: remainingOf(level, bot), raised: raisedAt(bot.state, event.time, history.aimed[event.bot], history.fired[event.bot]),
      });
    } else if (event.type === 'in') {
      if (event.door) history.comings.push({ bot: event.bot, door: event.door, time: event.time });
    } else if (event.type === 'aim') history.aimed[event.bot] = event.time;
    else if (event.type === 'drop' || event.type === 'throw') history.guns.set(event.gun, { since: event.time, how: event.type });
    else if (event.type === 'take') history.took = { step: event.step, time: event.time };
    else if (event.type === 'dead') history.dead = { dir: event.dir, how: event.how, step: event.step };
  }

  clear();
  history.read = (fight) => {
    if (fight.events !== events || fight.events.length < read) {
      events = fight.events;
      clear();
    }
    for (; read < events.length; read++) take(events[read], read, fight);
  };
  return history;
}
