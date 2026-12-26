import { describe, expect, it } from 'vitest';
import { BOTS, PLAYER, SEED } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { clear, segmentBox } from '../src/sim/geometry.js';
import { eyeOf } from '../src/sim/player.js';
import { createAutopilot, paceOf, playOut } from './autopilot.js';
import { AISLES, hold, level, overlaps, quiet, STILL, until } from './reading-room-helpers.js';

const seen = (fight, x, z) => {
  const eye = eyeOf(fight.player);
  return [0.1, PLAYER.chest, 1.7].some((height) => clear(eye, [x, height, z], fight.boxes));
};

const came = { entered: 0, late: 0, seen: null };

function lookAtEntries(fight, events) {
  for (const event of events) {
    if (event.type !== 'in' || !event.door?.startsWith('aisle')) continue;
    const bot = fight.bots[event.bot];
    came.entered++;
    if (event.time > fight.turnAt) came.late++;
    if (seen(fight, bot.x, bot.z)) came.seen ??= `bot ${bot.id} appeared at ${bot.x}, ${bot.z} before one at ${fight.player.x.toFixed(1)}, ${fight.player.z.toFixed(1)}`;
  }
}

const SOFT = ['glass', 'floor', 'passage', 'wall'];

function walkedThrough(fight) {
  for (const box of fight.turning) {
    if (overlaps(box, fight.player.x, fight.player.z, PLAYER.wallRadius - 0.01)) return `player at ${fight.time}`;
  }
  for (const box of fight.boxes) {
    if (SOFT.includes(box.kind)) continue;
    for (const bot of fight.bots) {
      if (bot.alive && overlaps(box, bot.x, bot.z, BOTS.radius - 0.01, BOTS.height)) return `bot ${bot.id} in ${box.kind} at ${fight.time.toFixed(2)}, ${bot.x.toFixed(2)}, ${bot.z.toFixed(2)}`;
    }
  }
  return null;
}

// Watching every step of a fight costs more than the fight, so only as many are watched as tell enough.
const WATCHED = 30;

describe('the reading room over 60 seeds', () => {
  // One run of the fights serves every test below: each fight is the dearest thing in the suite.
  const fights = Array.from({ length: 60 }, (_, k) => {
    const fight = createFight(level, k + 1);
    const autopilot = createAutopilot(k + 1);
    const one = { fight, seed: k + 1, through: null };
    const watched = k < WATCHED;
    let read = 0;
    const watch = (now) => {
      one.through ??= walkedThrough(now);
      lookAtEntries(now, now.events.slice(read));
      read = now.events.length;
    };
    Object.assign(one, playOut(fight, (now) => {
      if (watched) watch(now);
      return autopilot(now);
    }));
    if (watched) watch(fight);
    return one;
  });
  const won = fights.filter((one) => one.over === 'won');

  it('the made-up player wins between 40 and 80 % of the fights, each won one in 7 to 32 s of world time', () => {
    const times = won.map((one) => one.time).sort((a, b) => a - b);
    const longest = Math.max(...fights.map((one) => paceOf(one.fight)));
    console.log(`reading room: won ${won.length} of 60, world ${times[0].toFixed(2)} / ${times[times.length >> 1].toFixed(2)} / ${times.at(-1).toFixed(2)} s, longest quiet ${longest.toFixed(2)} s`);
    expect(won.length).toBeGreaterThanOrEqual(24);
    expect(won.length).toBeLessThanOrEqual(48);
    expect(times[0]).toBeGreaterThanOrEqual(7);
    expect(times.at(-1)).toBeLessThanOrEqual(32);
  });

  it('never lets more than 4 s of world time pass without a shot, a fall, a throw or an arrival', () => {
    for (const { fight, seed } of fights) expect(paceOf(fight), `seed ${seed}`).toBeLessThanOrEqual(4);
  });

  it('lets at least one in ten of all shots through a window in the shelves, and the bots use the windows too', () => {
    const count = { own: { all: 0, through: 0 }, theirs: { all: 0, through: 0 } };
    for (const { fight } of fights) {
      const flights = new Map();
      for (const event of fight.events) {
        if (event.type === 'shot') flights.set(event.id, event);
        if (event.type !== 'end' || !flights.has(event.id)) continue;
        const shot = flights.get(event.id);
        const side = shot.by === 'player' ? count.own : count.theirs;
        side.all++;
        const through = level.shelfRows.some((row) => {
          const inward = segmentBox(shot.from, event.at, row);
          const outward = segmentBox(event.at, shot.from, row);
          return inward > 0 && outward > 0 && inward + outward < 0.999;
        });
        if (through) side.through++;
      }
    }
    const told = ({ all, through }) => `${through} of ${all}`;
    console.log(`through a window in the shelves: own ${told(count.own)}; theirs ${told(count.theirs)}`);
    const share = (count.own.through + count.theirs.through) / (count.own.all + count.theirs.all);
    expect(share, 'widen the windows in SHELVES, src/sim/levels/reading-room.js').toBeGreaterThanOrEqual(0.1);
    expect(count.theirs.through, 'the bots hardly fire through a shelf: see atGap in src/sim/bots.js').toBeGreaterThanOrEqual(15);
  });

  it('never moves a stack through the player, and no bot ever walks through anything', () => {
    for (const { through, seed } of fights) expect(through, `seed ${seed}`).toBeNull();
  });

  it('brings nobody into the corridor in sight, wherever the player stands and looks', () => {
    for (const at of [[AISLES[0], -5.9], [AISLES[2], -6], [-8, -3], [8, -3], [0, -3]]) {
      const { fight, step } = quiet();
      until(step, () => fight.openAt !== null);
      Object.assign(fight.player, { x: at[0], z: at[1] });
      for (const bot of fight.bots) bot.alive = false;
      for (let i = 0; i < 240; i++) {
        hold(fight);
        lookAtEntries(fight, fight.step(STILL));
      }
    }
    expect(came.seen, 'see unseenSpot in src/sim/arrivals.js').toBeNull();
    expect(came.entered).toBeGreaterThan(40);
    expect(came.late, 'no bot ever had to wait and come later, so the hidden places were not tried').toBeGreaterThan(5);
  });

  it('can be won from the seed the game starts with, with a book thrown and a gun caught in the air', () => {
    const fight = createFight(level, SEED);
    expect(playOut(fight, createAutopilot(SEED)).over).toBe('won');
    expect(fight.events.some((event) => event.type === 'throw' && event.item === 'book')).toBe(true);
    expect(fight.events.some((event) => event.type === 'take' && event.air)).toBe(true);
  });
});
