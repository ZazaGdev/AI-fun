import { createBot } from './bots.js';
import { BOTS } from './feel.js';

export const totalOf = (level) => level.openers.length + level.arrivals.length + level.turn.doors.length;

function enter(fight, name) {
  const door = fight.level.doors[name];
  const bot = createBot(fight.bots.length, door.inside, door.place);
  const [x, z] = fight.level.places[door.place];
  bot.facing = Math.atan2(-(x - bot.x), -(z - bot.z));
  fight.bots.push(bot);
  fight.emit('in', { bot: bot.id, door: name });
  return bot;
}

function moveTurn(fight) {
  const { level } = fight;
  const since = fight.time - fight.turnAt;
  // A little longer than it moves, so that its last shift comes back to nothing.
  if (fight.turning && !fight.opened.includes(null) && since > Math.max(...fight.opened) + level.turn.slide + 0.1) return;
  const before = fight.turning;
  fight.turning = level.moving(since, fight.opened);
  fight.turning.forEach((each, i) => {
    each.shift = [before ? each.min[0] - before[i].min[0] : 0, 0, 0];
  });
  fight.boxes = level.boxes.concat(fight.turning);
}

export function arrive(fight) {
  const { level } = fight;
  const { turn, arrivals } = level;
  const fallen = fight.bots.filter((bot) => !bot.alive).length;
  if (fight.turnAt === null && (fallen >= turn.fallen || fight.time >= turn.at)) {
    fight.turnAt = fight.time;
    fight.emit('turn');
  }
  if (fight.turnAt !== null) {
    moveTurn(fight);
    if (fight.openAt === null && fight.time >= fight.turnAt + turn.glide + turn.opens) {
      fight.openAt = fight.time;
      fight.emit('open');
    }
  }
  let alive = fight.bots.length - fallen;
  if (fight.openAt !== null) {
    for (let k = 0; fight.waiting.length && alive < BOTS.mostAlive; k++, alive++) {
      const bot = enter(fight, fight.waiting.shift());
      bot.state = 'stand';
      bot.timer = turn.slide + turn.apart * k;
    }
    // Shut before one who has to wait, because he is seen but not yet in the fight, and a shot would go through him.
    fight.opened = fight.opened.map((from, i) => {
      if (from !== null || fight.waiting.includes(turn.doors[i])) return from;
      return fight.openAt === fight.time ? turn.glide + turn.opens : fight.time - fight.turnAt;
    });
  }
  const next = arrivals[fight.arrived];
  if (next && alive < BOTS.mostAlive && (fight.time >= next.at || alive < BOTS.fewest)) {
    fight.arrived++;
    enter(fight, next.door);
  }
}
