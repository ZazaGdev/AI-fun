import { arrive, totalOf } from './arrivals.js';
import { choosePlace, createBot, muzzleOf, restFor, updateBot } from './bots.js';
import { advanceBullet, createBullet } from './bullets.js';
import { BOTS, PLAYER, SEED, STEP } from './feel.js';
import { add, anglesTo, clear, length, minus, unit } from './geometry.js';
import { createGun, dropFromBot, stepGuns, takeGun, throwGun } from './guns.js';
import { linksOf, solidsOf } from './level.js';
import { aimShot, createPlayer, eyeOf, movePlayer, rateOf } from './player.js';
import { createRandom } from './random.js';

export function createFight(level, seed = SEED) {
  const fight = { seed, level };
  const total = totalOf(level);

  fight.emit = (type, more = {}) => fight.events.push({ type, step: fight.steps, time: fight.time, ...more });

  fight.shoot = (by, from, dir, speed, more = {}) => {
    const bullet = createBullet(fight.shots++, by, from, dir, speed, fight.time);
    fight.bullets.push(bullet);
    fight.emit('shot', { id: bullet.id, by, from: [...from], dir: [...dir], speed, ...more });
    return bullet;
  };

  // `hit` says what struck, where and which way, which is what the pieces of the figure fly by.
  fight.fell = (bot, hit) => {
    bot.alive = false;
    fight.emit('fall', { bot: bot.id, ...hit });
    dropFromBot(fight, bot);
  };

  function end(how, by, dir) {
    fight.player.dead = true;
    fight.over = 'dead';
    fight.emit('dead', { by, how, dir });
  }

  function openingShot(bot) {
    const { x, z } = fight.player;
    const beside = [x + BOTS.openingMiss, PLAYER.eye + BOTS.openingRise, z];
    // It has just fired, so it has to face the player, or its raised arm would point away.
    bot.facing = anglesTo([bot.x, 0, bot.z], [x, 0, z]).yaw;
    const from = muzzleOf(bot, beside, fight.boxes);
    const dir = unit(minus(beside, from));
    const bullet = fight.shoot(bot.id, from, dir, BOTS.bulletSpeed);
    const eye = eyeOf(fight.player);
    let near = 0;
    let far = length(minus(beside, from));
    for (let k = 0; k < 40; k++) {
      const middle = (near + far) / 2;
      if (length(minus(add(from, dir, middle), eye)) > BOTS.openingDistance) near = middle;
      else far = middle;
    }
    bullet.at = add(from, dir, near);
    restFor(bot, fight.random);
  }

  fight.restart = () => {
    Object.assign(fight, {
      random: createRandom(fight.seed), steps: 0, time: 0, rate: rateOf(createPlayer(level.start)), shots: 0,
      player: createPlayer(level.start, level.hand), links: linksOf(level), bullets: [], events: [], arrived: 0, waiting: [...level.turn.doors],
      turnAt: null, openAt: null, watchedFrom: null, opened: level.turn.doors.map(() => null), turning: null, boxes: level.boxes, over: null, wonAt: null,
      guns: level.guns.map((gun, id) => createGun(id, gun.rounds, gun.at, gun.kind)), gunIds: level.guns.length,
    });
    if (level.turn.there) {
      fight.turning = level.moving(0).map((each) => ({ ...each, shift: [0, 0, 0] }));
      fight.boxes = level.boxes.concat(fight.turning);
    }
    fight.bots = level.openers.map((place, id) => createBot(id, level.places[place], place));
    for (const bot of fight.bots) fight.emit('in', { bot: bot.id, door: null });
    openingShot(fight.bots[0]);
    for (const bot of fight.bots.slice(1)) choosePlace(bot, fight);
  };

  function targetsFor(bullet, was) {
    if (bullet.by === 'player') {
      return fight.bots.filter((bot) => bot.alive).map((bot) => ({ bot, was: [bot.wasX, bot.wasZ], now: [bot.x, bot.z], radius: BOTS.radius, height: BOTS.height }));
    }
    if (fight.over) return [];
    return [{ was, now: [fight.player.x, fight.player.z], radius: PLAYER.bodyRadius, height: PLAYER.height }];
  }

  function moveBullets(dt, was) {
    fight.bullets = fight.bullets.filter((bullet) => {
      const met = advanceBullet(bullet, dt, targetsFor(bullet, was), fight.boxes);
      if (!met) return true;
      const on = met.target ? (met.target.bot ? 'bot' : 'player') : met.box ? 'wall' : 'air';
      fight.emit('end', { id: bullet.id, at: met.at, on, kind: met.box?.kind ?? null, normal: met.normal });
      if (on === 'bot') fight.fell(met.target.bot, { by: 'bullet', at: met.at, dir: [...bullet.dir], speed: bullet.speed });
      else if (on === 'player') end('bullet', bullet.by, [...bullet.dir]);
      return false;
    });
  }

  function shove() {
    const { player } = fight;
    const bot = fight.bots.find((each) => each.alive && Math.hypot(each.x - player.x, each.z - player.z) < BOTS.shove
      && clear([each.x, PLAYER.chest, each.z], [player.x, PLAYER.chest, player.z], fight.boxes));
    if (bot) end('shove', bot.id, unit([player.x - bot.x, 0, player.z - bot.z]));
  }

  fight.step = (input) => {
    if (fight.over === 'dead') return [];
    const seen = fight.events.length;
    const { player } = fight;
    const was = [player.x, player.z];
    movePlayer(player, input, STEP, solidsOf(level, !!level.turn.there && fight.openAt !== null));
    player.sinceShot += STEP;
    player.sinceThrow += STEP;
    const { held } = player;
    const throws = !!held && !!(input.throw || (input.trigger && held.rounds === 0));
    const fires = !throws && !!input.trigger && held?.rounds > 0 && player.cooldown <= 0;
    if (fires) player.sinceShot = 0;
    if (throws) player.sinceThrow = 0;
    fight.rate = rateOf(player);
    const dt = fight.rate * STEP;
    fight.steps++;
    fight.time += dt;
    player.cooldown -= Math.max(fight.rate, PLAYER.reloadRate) * STEP;
    for (const bot of fight.bots) [bot.wasX, bot.wasZ] = [bot.x, bot.z];
    arrive(fight);
    for (const bot of fight.bots) if (bot.alive && !fight.over) updateBot(bot, fight, dt);
    if (fires) {
      const shot = aimShot(player, fight.bots, fight.boxes);
      held.rounds--;
      fight.shoot('player', shot.from, shot.dir, PLAYER.bulletSpeed, { rounds: held.rounds });
      player.cooldown = PLAYER.reload;
    }
    if (throws) throwGun(fight);
    moveBullets(dt, was);
    stepGuns(fight, dt);
    if (!fight.over) shove();
    if (!fight.over && fight.bots.length === total && fight.bots.every((bot) => !bot.alive)) {
      fight.over = 'won';
      fight.wonAt = fight.time;
      fight.emit('won');
    }
    takeGun(fight);
    return fight.events.slice(seen);
  };

  fight.restart();
  return fight;
}
