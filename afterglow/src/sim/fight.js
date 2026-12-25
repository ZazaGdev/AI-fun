import { BOTS, PLAYER, SEED, STEP } from './feel.js';
import { botAt, botAtDoor, choosePlace, restFor, updateBot } from './bots.js';
import { advanceBullet, createBullet } from './bullets.js';
import { add, length, minus, unit } from './geometry.js';
import { aimShot, createPlayer, eyeOf, movePlayer, rateOf } from './player.js';
import { createRandom } from './random.js';

const TOTAL = 2 + BOTS.arrivals.length;

export function createFight(seed = SEED) {
  const fight = { seed };

  fight.emit = (type, more = {}) => fight.events.push({ type, step: fight.steps, time: fight.time, ...more });

  fight.shoot = (by, from, dir, speed) => {
    const bullet = createBullet(fight.shots++, by, from, dir, speed, fight.time);
    fight.bullets.push(bullet);
    fight.emit('shot', { id: bullet.id, by, from: [...from], dir: [...dir], speed });
    return bullet;
  };

  function openingShot(bot) {
    const beside = [fight.player.x + BOTS.openingMiss, PLAYER.eye, fight.player.z];
    const from = [bot.x, BOTS.hand, bot.z];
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
      random: createRandom(fight.seed), steps: 0, time: 0, rate: rateOf(createPlayer()), shots: 0,
      player: createPlayer(), bullets: [], events: [], arrived: 0, over: null, wonAt: null,
    });
    fight.bots = [botAt(0, 'north'), botAt(1, 'west')];
    for (const bot of fight.bots) fight.emit('in', { bot: bot.id });
    openingShot(fight.bots[0]);
    choosePlace(fight.bots[1], fight);
  };

  function arrivals() {
    if (fight.arrived >= BOTS.arrivals.length) return;
    const living = fight.bots.filter((bot) => bot.alive).length;
    if (fight.time < BOTS.arrivals[fight.arrived] && living > 1) return;
    const bot = botAtDoor(fight.bots.length, fight.arrived % 2);
    fight.arrived++;
    fight.bots.push(bot);
    fight.emit('in', { bot: bot.id });
  }

  function targetsFor(bullet, was) {
    if (bullet.by === 'player') {
      return fight.bots.filter((bot) => bot.alive).map((bot) => ({ bot, was: [bot.wasX, bot.wasZ], now: [bot.x, bot.z], radius: BOTS.radius, height: BOTS.height }));
    }
    if (fight.over) return [];
    return [{ was, now: [fight.player.x, fight.player.z], radius: PLAYER.bodyRadius, height: PLAYER.height }];
  }

  function moveBullets(dt, was) {
    fight.bullets = fight.bullets.filter((bullet) => {
      const met = advanceBullet(bullet, dt, targetsFor(bullet, was));
      if (!met) return true;
      const on = !met.target ? 'wall' : met.target.bot ? 'bot' : 'player';
      fight.emit('end', { id: bullet.id, at: met.at, on });
      if (on === 'bot') {
        met.target.bot.alive = false;
        fight.emit('fall', { bot: met.target.bot.id });
      } else if (on === 'player') {
        fight.player.dead = true;
        fight.over = 'dead';
        fight.emit('dead', { by: bullet.by });
      }
      return false;
    });
    if (!fight.over && fight.bots.length === TOTAL && fight.bots.every((bot) => !bot.alive)) {
      fight.over = 'won';
      fight.wonAt = fight.time;
      fight.emit('won');
    }
  }

  fight.step = (input) => {
    if (fight.over === 'dead') return [];
    const seen = fight.events.length;
    const { player } = fight;
    const was = [player.x, player.z];
    movePlayer(player, input, STEP);
    player.sinceShot += STEP;
    const fires = input.trigger && player.cooldown <= 0;
    if (fires) player.sinceShot = 0;
    fight.rate = rateOf(player);
    const dt = fight.rate * STEP;
    fight.steps++;
    fight.time += dt;
    player.cooldown -= dt;
    for (const bot of fight.bots) [bot.wasX, bot.wasZ] = [bot.x, bot.z];
    arrivals();
    for (const bot of fight.bots) if (bot.alive && !fight.over) updateBot(bot, fight, dt);
    if (fires) {
      const shot = aimShot(player, fight.bots);
      fight.shoot('player', shot.from, shot.dir, PLAYER.bulletSpeed);
      player.cooldown = PLAYER.reload;
    }
    moveBullets(dt, was);
    return fight.events.slice(seen);
  };

  fight.restart();
  return fight;
}
