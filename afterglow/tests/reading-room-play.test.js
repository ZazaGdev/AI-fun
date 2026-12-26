import { describe, expect, it } from 'vitest';
import { aimAt, choosePlace, createBot, muzzleOf, sees, updateBot } from '../src/sim/bots.js';
import { BOTS, GUN, PLAYER, STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { anglesTo, clear, minus, segmentBox, unit } from '../src/sim/geometry.js';
import { dropFromBot, stepGuns } from '../src/sim/guns.js';
import { isFree } from '../src/sim/level.js';
import { eyeOf } from '../src/sim/player.js';
import { createRandom } from '../src/sim/random.js';
import { AISLES, hold, level, overlaps, quiet, STILL, until } from './reading-room-helpers.js';

const { turn, places } = level;

describe('the book and the gun', () => {
  it('begins with a book, which a left click throws and which breaks a bot and can be taken again', () => {
    const fight = createFight(level, 1);
    expect(fight.player.held).toEqual({ kind: 'book', rounds: 0 });
    const [bot] = fight.bots;
    const { yaw, pitch } = anglesTo(eyeOf(fight.player), [bot.x, 1.6, bot.z]);
    fight.step({ ...STILL, yaw, pitch, trigger: true });
    expect(fight.events.find((event) => event.type === 'throw').item).toBe('book');
    expect(fight.player.held).toBeNull();
    while (bot.alive && fight.time < 2) fight.step({ ...STILL, yaw, pitch });
    expect(fight.events.find((event) => event.type === 'fall')).toMatchObject({ bot: bot.id, by: 'gun' });

    const book = fight.guns.find((gun) => gun.kind === 'book' && gun.at[0] < 0);
    fight.player.held = null;
    Object.assign(fight.player, { x: book.at[0], z: book.at[2] + 0.9 });
    hold(fight);
    fight.step(STILL);
    expect(fight.player.held).toEqual({ kind: 'book', rounds: 0 });
  });

  it('gives the gun on the desk only to one who has gone into the hall, and a loaded one before a book', () => {
    const [gun] = level.guns;
    const [row] = level.shelfRows.filter((each) => each.max[2] < level.places.across[1]);
    expect(row.max[2] + PLAYER.wallRadius - gun.at[2]).toBeGreaterThan(GUN.reach);
    const fight = createFight(level, 1);
    fight.player.held = null;
    Object.assign(fight.player, { x: gun.at[0], z: gun.at[2] + 0.6 });
    fight.guns.push({ ...fight.guns[1], id: 99, at: [fight.player.x, 0.05, fight.player.z] });
    hold(fight);
    fight.step(STILL);
    expect(fight.player.held).toEqual({ kind: 'gun', rounds: 3 });
  });
});

function passing(where) {
  const fight = createFight(where, 1);
  const bot = createBot(0, places.gapWest, 'gapEast');
  Object.assign(fight, { bots: [bot], bullets: [] });
  Object.assign(fight.player, { x: 0, z: 1.3 });
  const through = [];
  const step = () => {
    updateBot(bot, fight, STEP);
    for (const box of fight.boxes) {
      if (box.kind !== 'floor' && overlaps(box, bot.x, bot.z, BOTS.radius - 0.01, BOTS.height)) through.push(box.kind);
    }
  };
  const there = () => Math.hypot(bot.x - places.gapEast[0], bot.z - places.gapEast[1]) < 1e-6;
  return { fight, bot, step, there, through };
}

describe('a bot at a gap in the books', () => {
  it('stops where it sees the player through one, aims, fires through it though the player has stepped aside, and walks on', () => {
    const { fight, bot, step, there, through } = passing(level);
    until(step, () => bot.state === 'aim');
    expect(there()).toBe(false);
    const stopped = [bot.x, bot.z];
    const mark = [...bot.mark];
    const from = muzzleOf(bot, [fight.player.x, PLAYER.chest, fight.player.z], fight.boxes);
    expect(level.shelfRows.some((row) => segmentBox(from, mark, row) !== null), 'no shelf between').toBe(true);
    expect(clear(from, mark, fight.boxes)).toBe(true);

    const hidden = [0.5, -0.5, 0.8, -0.8, 1.1, -1.1].find((off) => {
      const player = { ...fight.player, x: fight.player.x + off };
      return !aimAt(muzzleOf(bot, [player.x, PLAYER.chest, player.z], fight.boxes), player, fight.boxes);
    });
    expect(hidden, 'no step aside hides the player from this gap').toBeDefined();
    fight.player.x += hidden;
    const shots = () => fight.events.filter((event) => event.type === 'shot' && event.by === bot.id);
    const before = shots().length;
    let aimed = 0;
    until(() => {
      step();
      aimed += STEP;
    }, () => bot.state !== 'aim');
    expect(aimed).toBeCloseTo(BOTS.aim, 1);
    expect([bot.x, bot.z]).toEqual(stopped);
    expect(shots()).toHaveLength(before + 1);
    const shot = shots().at(-1);
    const towards = unit(minus(mark, shot.from));
    const off = Math.acos(Math.min(1, shot.dir.reduce((sum, each, i) => sum + each * towards[i], 0)));
    expect(off).toBeLessThanOrEqual((BOTS.spreadDegrees + 0.01) * (Math.PI / 180));

    until(() => {
      step();
      if (!there()) expect(bot.place, 'it gave up its way: see onItsWay in src/sim/bots.js').toBe('gapEast');
    }, there);
    expect(through).toEqual([]);
  });

  it('does not stop in a level without shelf rows', () => {
    const { bot, step, there } = passing({ ...level, shelfRows: undefined });
    until(() => {
      step();
      expect(bot.state, `it stopped at ${bot.x.toFixed(2)}`).toBe('walk');
    }, there);
  });
});

describe('where the bots may go', () => {
  it('is not into the aisle of a player who does not see the one who chooses', () => {
    const player = { x: -7.6, z: 1.3 };
    const [aisle] = level.aisles;
    const inAisle = (name) => places[name][0] <= aisle.maxX && places[name][1] >= aisle.minZ && places[name][1] <= aisle.maxZ;
    const chosen = (at) => {
      const fight = createFight(level, 1);
      Object.assign(fight.player, player);
      const bot = createBot(0, at, 'across');
      fight.bots = [bot];
      const names = new Set();
      for (let i = 0; i < 300; i++) {
        bot.place = 'across';
        choosePlace(bot, fight);
        names.add(bot.place);
      }
      return [...names].filter(inAisle);
    };
    const [there, away] = [places.across, [4, 5]];
    const fight = createFight(level, 1);
    expect(sees(...there, { ...fight.player, ...player }, fight.boxes)).toBe(true);
    expect(sees(...away, { ...fight.player, ...player }, fight.boxes)).toBe(false);
    expect(chosen(there), 'one who is seen may come').not.toEqual([]);
    expect(chosen(away), 'see barred in src/sim/bots.js').toEqual([]);
  });
});

describe('the guns of the reading room', () => {
  it('come down where the player can get at them, with the stacks shut and open', () => {
    const random = createRandom(3);
    for (const open of [false, true]) {
      let k = 0;
      while (k < 250) {
        const fight = createFight(level, k + 1);
        if (open) Object.assign(fight, { turnAt: 0, openAt: 0, boxes: level.boxes.concat(level.moving(turn.glide)) });
        const at = () => [random() * 18 - 9, random() * 15.2 - 8.6];
        let [bx, bz] = at();
        while (!isFree(level, bx, bz, BOTS.radius, open)) [bx, bz] = at();
        let [px, pz] = at();
        while (!isFree(level, px, pz, PLAYER.wallRadius, open)) [px, pz] = at();
        Object.assign(fight.player, { x: px, z: pz });
        fight.guns = [];
        dropFromBot(fight, { id: 0, x: bx, z: bz });
        const [gun] = fight.guns;
        for (let step = 0; step < 1200 && gun.state !== 'lie'; step++) stepGuns(fight, STEP);
        expect(gun.state, `fall ${k}`).toBe('lie');
        expect(isFree(level, gun.at[0], gun.at[2], PLAYER.wallRadius, open), `fall ${k} lies at ${gun.at}`).toBe(true);
        k++;
      }
    }
  });

  it('come down within reach also when they fall as the stacks open', () => {
    for (let k = 0; k < 40; k++) {
      const { fight, step } = quiet(k + 1);
      until(step, () => fight.turnAt !== null && fight.time >= fight.turnAt + 0.5 + k * 0.05);
      const bot = fight.bots.find((each) => each.alive && each.z < -6.6);
      if (!bot) continue;
      const gun = fight.guns.length;
      fight.fell(bot, { by: 'bullet', at: [bot.x, 1.2, bot.z], dir: [0, 0, -1], speed: 26 });
      const fallen = fight.guns[gun];
      until(step, () => fallen.state === 'lie' || !fight.guns.includes(fallen));
      expect(isFree(level, fallen.at[0], fallen.at[2], PLAYER.wallRadius, true), `${fallen.at}`).toBe(true);
    }
  });

  it('are never out of reach of a throw: a thrown book that hits the shut stacks lies before them', () => {
    const { fight, step } = quiet();
    Object.assign(fight.player, { x: AISLES[3], z: -2.6 });
    step({ ...STILL, trigger: true });
    const book = fight.guns.at(-1);
    until(step, () => book.state === 'lie' || !fight.guns.includes(book));
    expect(book.spot[1]).toBeGreaterThan(-3.4);
  });
});
