import { createBot } from './bots.js';
import { BOTS, PLAYER } from './feel.js';
import { clear } from './geometry.js';
import { linksOf } from './level.js';
import { eyeOf } from './player.js';

export const totalOf = (level) => level.openers.length + level.arrivals.length + level.turn.doors.length;

function enter(fight, name, at = fight.level.doors[name].inside) {
  const door = fight.level.doors[name];
  const bot = createBot(fight.bots.length, at, door.place);
  const [x, z] = fight.level.places[door.place];
  bot.facing = Math.atan2(-(x - bot.x), -(z - bot.z));
  fight.bots.push(bot);
  fight.emit('in', { bot: bot.id, door: name });
  return bot;
}

function inSight(fight, [x, z]) {
  const eye = eyeOf(fight.player);
  return [0.1, PLAYER.chest, BOTS.height - 0.1].some((height) => [-BOTS.radius, 0, BOTS.radius].some((off) => clear(eye, [x + off, height, z], fight.boxes)));
}

const unseenSpot = (fight) => fight.level.turn.later.find((spot) => !inSight(fight, spot)
  && fight.bots.every((bot) => !bot.alive || Math.hypot(bot.x - spot[0], bot.z - spot[1]) > 2 * BOTS.radius));

const farDoor = ({ level, player }) => level.arrivals.map(({ door }) => door)
  .reduce((best, door) => (away(level, door, player) > away(level, best, player) ? door : best));
const away = (level, door, { x, z }) => Math.hypot(level.doors[door].inside[0] - x, level.doors[door].inside[1] - z);

function moveTurn(fight) {
  const { level } = fight;
  const { turn } = level;
  const since = fight.time - fight.turnAt;
  const opening = fight.opened.includes(null) ? Infinity : Math.max(...fight.opened) + turn.slide;
  // A little longer than it moves, so that its last shift comes back to nothing.
  if (fight.turning && since > (turn.there ? turn.glide : opening) + 0.1) return;
  const before = fight.turning;
  fight.turning = level.moving(since, fight.opened);
  fight.turning.forEach((each, i) => {
    each.shift = [before ? each.min[0] - before[i].min[0] : 0, 0, 0];
  });
  fight.boxes = level.boxes.concat(fight.turning);
}

// Nobody may appear in sight, so behind a turn that stands in the room they come in while it still hides them.
function letIn(fight, alive, setOff) {
  const { turn } = fight.level;
  const wait = Math.max(0, fight.turnAt + turn.glide + turn.opens - fight.time);
  let watched = false;
  for (let k = 0; fight.waiting.length && alive < BOTS.mostAlive; k++, alive++) {
    const spot = !turn.there || setOff ? undefined : unseenSpot(fight);
    if (turn.there && !setOff && !spot) {
      watched = true;
      break;
    }
    const bot = enter(fight, fight.waiting.shift(), spot);
    bot.state = 'stand';
    bot.timer = wait + turn.slide + turn.apart * k;
  }
  // One who stands in the corridor sees every hidden spot, and the fight would wait for him for ever.
  if (!watched) fight.watchedFrom = null;
  else if (fight.watchedFrom === null) fight.watchedFrom = fight.time;
  else if (fight.time - fight.watchedFrom >= turn.patience) {
    fight.watchedFrom = null;
    fight.waiting.shift();
    enter(fight, farDoor(fight));
    alive++;
  }
  return alive;
}

export function arrive(fight) {
  const { level } = fight;
  const { turn, arrivals } = level;
  const fallen = fight.bots.filter((bot) => !bot.alive).length;
  let setOff = false;
  if (fight.turnAt === null && (fallen >= turn.fallen || fight.time >= turn.at)) {
    fight.turnAt = fight.time;
    setOff = true;
    fight.emit('turn');
  }
  if (fight.turnAt !== null) {
    moveTurn(fight);
    if (fight.openAt === null && fight.time >= fight.turnAt + turn.glide + turn.opens) {
      fight.openAt = fight.time;
      fight.emit('open');
      if (turn.there) fight.links = linksOf(level, true);
    }
  }
  let alive = fight.bots.length - fallen;
  if (turn.there ? fight.turnAt !== null : fight.openAt !== null) {
    alive = letIn(fight, alive, setOff);
    // Shut before one who has to wait, because he is seen but not yet in the fight, and a shot would go through him.
    if (!turn.there) {
      fight.opened = fight.opened.map((from, i) => {
        if (from !== null || fight.waiting.includes(turn.doors[i])) return from;
        return fight.openAt === fight.time ? turn.glide + turn.opens : fight.time - fight.turnAt;
      });
    }
  }
  const next = arrivals[fight.arrived];
  if (next && alive < BOTS.mostAlive && (fight.time >= next.at || alive < BOTS.fewest)) {
    fight.arrived++;
    enter(fight, next.door);
  }
}
