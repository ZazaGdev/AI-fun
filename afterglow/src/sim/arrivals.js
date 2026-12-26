import { createBot } from './bots.js';
import { BOTS } from './feel.js';

export const totalOf = (level) => level.openers.length + level.arrivals.length + level.train.doors.length;

function enter(fight, name) {
  const door = fight.level.doors[name];
  const bot = createBot(fight.bots.length, door.inside, door.place);
  const [x, z] = fight.level.places[door.place];
  bot.facing = Math.atan2(-(x - bot.x), -(z - bot.z));
  fight.bots.push(bot);
  fight.emit('in', { bot: bot.id, door: name });
  return bot;
}

function moveTrain(fight) {
  const { level } = fight;
  const since = fight.time - fight.trainAt;
  // A little longer than it moves, so that its last shift comes back to nothing.
  if (fight.train && !fight.opened.includes(null) && since > Math.max(...fight.opened) + level.train.slide + 0.1) return;
  const before = fight.train;
  fight.train = level.moving(since, fight.opened);
  fight.train.forEach((each, i) => {
    each.shift = [before ? each.min[0] - before[i].min[0] : 0, 0, 0];
  });
  fight.boxes = level.boxes.concat(fight.train);
}

export function arrive(fight) {
  const { level } = fight;
  const { train, arrivals } = level;
  const fallen = fight.bots.filter((bot) => !bot.alive).length;
  if (fight.trainAt === null && (fallen >= train.fallen || fight.time >= train.at)) {
    fight.trainAt = fight.time;
    fight.emit('train');
  }
  if (fight.trainAt !== null) {
    moveTrain(fight);
    if (fight.doorsAt === null && fight.time >= fight.trainAt + train.glide + train.opens) {
      fight.doorsAt = fight.time;
      fight.emit('doors');
    }
  }
  let alive = fight.bots.length - fallen;
  if (fight.doorsAt !== null) {
    for (let k = 0; fight.aboard.length && alive < BOTS.mostAlive; k++, alive++) {
      const bot = enter(fight, fight.aboard.shift());
      bot.state = 'door';
      bot.timer = train.slide + train.apart * k;
    }
    // Shut before one who has to wait, because he is seen but not yet in the fight, and a shot would go through him.
    fight.opened = fight.opened.map((from, i) => {
      if (from !== null || fight.aboard.includes(train.doors[i])) return from;
      return fight.doorsAt === fight.time ? train.glide + train.opens : fight.time - fight.trainAt;
    });
  }
  const next = arrivals[fight.arrived];
  if (next && alive < BOTS.mostAlive && (fight.time >= next.at || alive < BOTS.fewest)) {
    fight.arrived++;
    enter(fight, next.door);
  }
}
