import { describe, expect, it } from 'vitest';
import { advanceBullet, createBullet } from '../src/sim/bullets.js';
import { BOTS, PLAYER, STEP, TIME } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { add, clear, length, minus, segmentBox, unit, viewBasis } from '../src/sim/geometry.js';
import { isFree, solidsOf } from '../src/sim/level.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { aimShot, eyeOf, movePlayer, createPlayer } from '../src/sim/player.js';
import { createRandom } from '../src/sim/random.js';

const BOXES = FIRST_TRAIN.boxes.concat(FIRST_TRAIN.moving(100));

// How near a bullet's endless line comes to a standing capsule's axis, found by small steps and not by the code under test.
function nearest(from, dir, [x, z], radius, height) {
  let best = Infinity;
  for (let s = 0; s < 8; s += 0.001) {
    const p = add(from, dir, s);
    const y = Math.min(height - radius, Math.max(radius, p[1]));
    best = Math.min(best, Math.hypot(p[0] - x, p[1] - y, p[2] - z));
  }
  return best;
}

function fly(shot, rate, target) {
  const bullet = createBullet(0, 'bot', shot.from, shot.dir, shot.speed, 0);
  const dt = rate * STEP;
  for (let step = 0; step * dt * shot.speed < 9; step++) {
    const at = (time) => [target.x + target.vx * time, target.z + target.vz * time];
    const met = advanceBullet(bullet, dt, [{ was: at(step * dt), now: at((step + 1) * dt), radius: target.radius, height: target.height }], []);
    if (met) return true;
  }
  return false;
}

function flight(bullet, boxes) {
  let met = null;
  for (let step = 0; step < 400 && !met; step++) met = advanceBullet(bullet, STEP, [], boxes);
  return met;
}

describe('swept hits', () => {
  it('give the same answer whether time crawls or runs, over 500 shots, many of them grazing', () => {
    const random = createRandom(5);
    let hits = 0;
    for (let k = 0; k < 500; k++) {
      const [radius, height] = k % 2 ? [BOTS.radius, BOTS.height] : [PLAYER.bodyRadius, PLAYER.height];
      const speed = k % 4 < 2 ? BOTS.bulletSpeed : PLAYER.bulletSpeed;
      const angle = random() * Math.PI * 2;
      const distance = 1 + random() * 4;
      const [ux, uz] = [Math.cos(angle), Math.sin(angle)];
      const grazing = k % 5 < 3;
      const off = grazing ? radius + (random() * 2 - 1) * 0.01 : random() * radius * 2.5;
      const side = random() < 0.5 ? -1 : 1;
      const moving = k % 7 === 0;
      const target = { x: ux * distance - uz * off * side, z: uz * distance + ux * off * side, vx: moving ? random() * 4 - 2 : 0, vz: moving ? random() * 4 - 2 : 0, radius, height };
      const shot = { from: [0, radius + 0.1 + random() * (height - 2 * radius - 0.2), 0], dir: [ux, 0, uz], speed };
      const fast = fly(shot, 1, target);
      expect(fly(shot, TIME.crawl, target), `shot ${k}`).toBe(fast);
      if (!moving && Math.abs(off - radius) > 0.0005) expect(fast, `shot ${k}, passing ${off - radius} m outside`).toBe(off < radius);
      hits += fast;
    }
    expect(hits).toBeGreaterThan(150);
    expect(hits).toBeLessThan(400);
  });

  it('take the capsule by its round ends as well', () => {
    for (const [y, hits] of [[PLAYER.height - 0.01, true], [PLAYER.height + 0.01, false]]) {
      expect(fly({ from: [0, y, 0], dir: [1, 0, 0], speed: 15 }, 1, { x: 2, z: 0, vx: 0, vz: 0, radius: 0.2, height: PLAYER.height })).toBe(hits);
    }
  });

  it('never let a bullet through a box, and end one that leaves the place', () => {
    const random = createRandom(9);
    let left = 0;
    for (let k = 0; k < 600; k++) {
      const from = [random() * 24 - 12, 0.3 + random() * 3, random() * 10 - 6];
      if (BOXES.some((box) => segmentBox(from, from, box) !== null)) continue;
      const dir = unit([random() - 0.5, (random() - 0.5) * 0.3, random() - 0.5]);
      const met = flight(createBullet(k, 'player', from, dir, PLAYER.bulletSpeed, 0), BOXES);
      expect(met, `shot ${k} flies on for ever`).not.toBeNull();
      expect(clear(from, add(met.at, dir, -0.001), BOXES), `shot ${k} passed a box`).toBe(true);
      if (!met.box) left++;
    }
    expect(left).toBeGreaterThan(0);
  });

  it('count the nearest thing on the way', () => {
    const bot = { was: [3, 0], now: [3, 0], radius: 0.24, height: 1.8 };
    const wall = { min: [1, 0, -1], max: [1.2, 4, 1] };
    const bullet = createBullet(0, 'player', [0, 1, 0], [1, 0, 0], 400, 0);
    expect(advanceBullet(bullet, 0.01, [bot], [wall]).target).toBeNull();
  });
});

describe('aim', () => {
  it('sends the bullet within 1 cm of what is under the middle of the picture, from 200 places and directions', () => {
    const random = createRandom(21);
    const player = createPlayer(FIRST_TRAIN.start);
    let tried = 0;
    for (let k = 0; tried < 200; k++) {
      Object.assign(player, { x: random() * 24 - 12, z: random() * 7 - 3.4, vx: 0, vz: 0 });
      if (!isFree(FIRST_TRAIN, player.x, player.z)) continue;
      tried++;
      movePlayer(player, { yaw: random() * Math.PI * 2, pitch: random() * 1.6 - 0.8 }, STEP, solidsOf(FIRST_TRAIN));
      const { from, dir, point } = aimShot(player, [], BOXES);
      const { forward } = viewBasis(player.yaw, player.pitch);
      const eye = eyeOf(player);
      expect(length(minus(add(eye, forward, length(minus(point, eye))), point))).toBeLessThan(1e-9);
      const met = flight(createBullet(k, 'player', from, dir, PLAYER.bulletSpeed, 0), BOXES);
      // Under the open sky there is nothing to stop at, so the way itself has to pass the point.
      const there = met.box ? met.at : add(from, dir, length(minus(point, from)));
      expect(length(minus(there, point)), `place ${k}`).toBeLessThan(0.01);
    }
  });

  it('starts the bullet at the muzzle, and at the eye when a wall is in between', () => {
    const player = createPlayer(FIRST_TRAIN.start);
    expect(length(minus(aimShot(player, [], BOXES).from, eyeOf(player)))).toBeGreaterThan(0.4);
    Object.assign(player, { x: -12.7, z: 2.5, yaw: Math.PI / 2 });
    expect(aimShot(player, [], BOXES).from).toEqual(eyeOf(player));
  });
});

describe('stepping aside', () => {
  const opening = () => {
    const fight = createFight(FIRST_TRAIN);
    const bullet = fight.bullets[0];
    return { fight, bullet };
  };

  it('lets a shot pass whose way is free of your middle by more than 0.2 m', () => {
    for (const [off, dies] of [[0.21, false], [0.19, true]]) {
      const { fight } = opening();
      fight.bots.forEach((bot) => (bot.alive = false));
      fight.bots.length = 1;
      fight.arrived = FIRST_TRAIN.arrivals.length;
      const { player } = fight;
      fight.bullets = [createBullet(0, 0, [player.x + off, 1.2, player.z - 3], [0, 0, 1], BOTS.bulletSpeed, 0)];
      for (let k = 0; k < 1200; k++) fight.step({ yaw: 0, pitch: 0 });
      expect(player.dead, `${off} m aside`).toBe(dies);
      expect(nearest([player.x + off, 1.2, player.z - 3], [0, 0, 1], [player.x, player.z], 0.2, 1.7)).toBeCloseTo(off, 3);
    }
  });

  it('lets a player 1.5 m from a bullet still step out of its way', () => {
    const { fight, bullet } = opening();
    const { player } = fight;
    bullet.at = [player.x, 1.2, player.z - 1.5];
    bullet.dir = [0, 0, 1];
    for (let k = 0; k < 60; k++) fight.step({ strafe: -1, yaw: 0, pitch: 0 });
    expect(player.dead).toBe(false);
    expect(fight.events.some((event) => event.type === 'end' && event.id === bullet.id && event.on === 'wall')).toBe(true);
  });
});
