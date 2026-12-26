import { describe, expect, it } from 'vitest';
import { BOTS, GUN, PLAYER, STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { add, length, minus, segmentBox, viewBasis } from '../src/sim/geometry.js';
import { dropFromBot, stepGuns, takeGun } from '../src/sim/guns.js';
import { isFree, solidsOf } from '../src/sim/level.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { aimShot, eyeOf, movePlayer } from '../src/sim/player.js';
import { createRandom } from '../src/sim/random.js';
import { createAutopilot, playOut } from './autopilot.js';

const STILL = { forward: 0, strafe: 0, yaw: 0, pitch: 0, trigger: false };
const PRESS = { ...STILL, trigger: true };

// A fight with nobody in it, so that only the gun is looked at.
function alone(seed = 1) {
  const fight = createFight(FIRST_TRAIN, seed);
  fight.bots.forEach((bot) => (bot.alive = false));
  fight.bullets = [];
  fight.arrived = FIRST_TRAIN.arrivals.length;
  fight.waiting = [];
  fight.over = 'test';
  return fight;
}

const shotsOf = (fight) => fight.events.filter((event) => event.type === 'shot' && event.by === 'player');

describe('the gun', () => {
  it('holds four shots and then none', () => {
    const fight = alone();
    for (let k = 0; k < 4; k++) {
      fight.step(PRESS);
      while (fight.player.cooldown > 0) fight.step(STILL);
    }
    expect(shotsOf(fight)).toHaveLength(GUN.rounds);
    expect(shotsOf(fight).map((event) => event.rounds)).toEqual([3, 2, 1, 0]);
    expect(fight.player.held).toEqual({ kind: 'gun', rounds: 0 });
  });

  it('is ready again within 0.9 s of real time when you stand, and sooner when you move', () => {
    for (const [move, most] of [[{}, 0.9], [{ strafe: -1 }, 0.4]]) {
      const fight = alone();
      for (let k = 0; k < 60; k++) fight.step({ ...STILL, ...move });
      fight.step({ ...PRESS, ...move });
      let steps = 0;
      for (; fight.player.cooldown > 0; steps++) fight.step({ ...STILL, ...move });
      expect(steps * STEP).toBeLessThanOrEqual(most);
      expect(steps * STEP).toBeGreaterThan(0.3);
    }
  });

  it('is thrown by the left button when it is empty, and by the right button at any time', () => {
    const empty = alone();
    empty.player.held = { rounds: 0 };
    empty.step(PRESS);
    expect(empty.player.held).toBeNull();
    expect(empty.events.map((event) => event.type)).toContain('throw');
    expect(shotsOf(empty)).toHaveLength(0);

    const full = alone();
    full.step({ ...STILL, throw: true });
    expect(full.events.find((event) => event.type === 'throw').rounds).toBe(GUN.rounds);
    expect(full.player.held).toBeNull();
    full.step(PRESS);
    expect(shotsOf(full)).toHaveLength(0);
  });

  it('pushes time like a shot when it is thrown', () => {
    const fight = alone();
    fight.step({ ...STILL, throw: true });
    expect(fight.rate).toBe(1);
  });

  it('lies where it fell with the rounds it had, and is taken by walking over it, a loaded one first', () => {
    const fight = alone();
    fight.player.held = null;
    const { player } = fight;
    fight.guns = [
      { id: 7, kind: 'gun', rounds: 0, state: 'lie', at: [player.x, GUN.rest, player.z] },
      { id: 8, kind: 'gun', rounds: 2, state: 'lie', at: [player.x + 1, GUN.rest, player.z] },
    ];
    fight.step(STILL);
    expect(player.held).toEqual({ kind: 'gun', rounds: 2 });
    fight.step({ ...STILL, throw: true });
    fight.step(STILL);
    expect(player.held).toEqual({ kind: 'gun', rounds: 0 });
  });

  it('is not taken from farther than 1.1 m or higher than 2.2 m', () => {
    for (const [off, high, taken] of [[1.09, 0.05, true], [1.11, 0.05, false], [0.5, 2.19, true], [0.5, 2.21, false]]) {
      const fight = alone();
      fight.player.held = null;
      fight.guns = [{ id: 7, kind: 'gun', rounds: 1, state: 'lie', at: [fight.player.x - off, high, fight.player.z] }];
      takeGun(fight);
      expect(!!fight.player.held, `${off} m aside, ${high} m high`).toBe(taken);
    }
  });
});

describe('a thrown gun', () => {
  const whereItStruck = (fight, view) => {
    const struck = () => fight.events.find((event) => event.type === 'drop' && event.bot === null);
    for (let k = 0; !struck() && k < 120 * 30; k++) fight.step({ ...STILL, ...view });
    return struck().at;
  };

  it('gets within 0.15 m of the point under the middle of the picture, up to 5 m away', () => {
    const random = createRandom(31);
    let thrown = 0;
    for (let k = 0; thrown < 150 && k < 4000; k++) {
      const fight = alone();
      const { player } = fight;
      Object.assign(player, { x: random() * 24 - 12, z: random() * 7 - 3.4, vx: 0, vz: 0 });
      if (!isFree(FIRST_TRAIN, player.x, player.z)) continue;
      const view = { yaw: random() * Math.PI * 2, pitch: random() * 1.6 - 1 };
      movePlayer(player, view, STEP, solidsOf(FIRST_TRAIN));
      const { point, from } = aimShot(player, [], fight.boxes);
      const far = length(minus(point, eyeOf(player)));
      if (far > 5 || far < 0.6) continue;
      // Only a way that is free by the width of the gun: a corner it would catch on rightly stops it.
      const near = add(point, viewBasis(view.yaw, view.pitch).forward, -0.3);
      if (fight.boxes.some((each) => segmentBox(from, near, each, GUN.radius + 0.01) !== null)) continue;
      thrown++;
      fight.step({ ...STILL, ...view, throw: true });
      expect(length(minus(whereItStruck(fight, view), point)), `throw ${k}, ${far.toFixed(2)} m`).toBeLessThan(0.15);
    }
    expect(thrown).toBe(150);
  });

  it('breaks a bot, and the bot lets go of its own', () => {
    const fight = createFight(FIRST_TRAIN, 1);
    fight.bullets = [];
    fight.step({ ...STILL, throw: true });
    for (let k = 0; k < 2000 && fight.bots[0].alive; k++) fight.step(STILL);
    expect(fight.bots[0].alive).toBe(false);
    expect(fight.events.find((event) => event.type === 'fall').by).toBe('gun');
    expect(fight.events.filter((event) => event.type === 'drop').map((event) => event.bot).sort()).toEqual([0, null]);
  });

  it('never goes through a box, and always comes to lie where it can be had', () => {
    const random = createRandom(12);
    for (let k = 0; k < 300; k++) {
      const fight = alone();
      const { player } = fight;
      Object.assign(player, { x: random() * 24 - 12, z: random() * 7 - 3.4, vx: 0, vz: 0 });
      if (!isFree(FIRST_TRAIN, player.x, player.z)) continue;
      const view = { yaw: random() * Math.PI * 2, pitch: random() * 2.6 - 1.3 };
      fight.step({ ...STILL, ...view, throw: true });
      const gun = fight.guns.at(-1);
      let flown = false;
      for (let step = 0; step < 120 * 300 && gun.state !== 'lie' && fight.guns.includes(gun); step++) {
        const [was, state] = [[...gun.at], gun.state];
        stepGuns(fight, STEP);
        if (state === 'throw' && gun.state === 'throw') {
          expect(fight.boxes.every((each) => segmentBox(was, gun.at, each) === null), `throw ${k} passed a box`).toBe(true);
          flown = true;
        }
      }
      if (!fight.guns.includes(gun)) continue;
      expect(gun.state, `throw ${k}`).toBe('lie');
      expect(isFree(FIRST_TRAIN, gun.at[0], gun.at[2]), `throw ${k} lies at ${gun.at}`).toBe(true);
      expect(flown || gun.state === 'lie').toBe(true);
    }
  });
});

function walkable() {
  const step = 0.2;
  const key = (i, j) => `${i},${j}`;
  const start = [Math.round(FIRST_TRAIN.start.x / step), Math.round(FIRST_TRAIN.start.z / step)];
  const seen = new Set([key(...start)]);
  const queue = [start];
  for (const [i, j] of queue) {
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (seen.has(key(a, b)) || !isFree(FIRST_TRAIN, a * step, b * step)) continue;
      seen.add(key(a, b));
      queue.push([a, b]);
    }
  }
  return (x, z) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => seen.has(key(Math.round(x / step) + a, Math.round(z / step) + b))));
}

describe('the gun a fallen bot lets go', () => {
  const reached = walkable();
  const random = createRandom(44);
  const spot = () => {
    for (;;) {
      const [x, z] = [random() * 25 - 12.5, random() * 7 - 3.4];
      if (isFree(FIRST_TRAIN, x, z)) return [x, z];
    }
  };
  const falls = Array.from({ length: 500 }, (_, k) => {
    const inside = [[-7.5, -4.9], [2.5, -4.9], [-14, 0], [14, 0], [7.5, -4.9]][(k / 10) % 5];
    return { bot: k % 10 ? spot() : inside, player: spot() };
  });

  function launch({ bot, player }, stand = player) {
    const fight = alone();
    if (bot[1] < -4) {
      fight.turnAt = -100;
      fight.boxes = FIRST_TRAIN.boxes.concat(FIRST_TRAIN.moving(100));
    }
    Object.assign(fight.player, { x: player[0], z: player[1], held: null });
    fight.guns = [];
    dropFromBot(fight, { id: 0, x: bot[0], z: bot[1] });
    Object.assign(fight.player, { x: stand[0], z: stand[1] });
    return { fight, gun: fight.guns[0] };
  }

  it('lands on free floor the player can walk to, within 5 m of the bot, over 500 falls', () => {
    falls.forEach((one, k) => {
      const { fight, gun } = launch(one);
      for (let step = 0; step < 600 && gun.state !== 'lie'; step++) stepGuns(fight, STEP);
      expect(gun.state, `fall ${k}`).toBe('lie');
      const [x, , z] = gun.at;
      expect(isFree(FIRST_TRAIN, x, z), `fall ${k} lies at ${x}, ${z}`).toBe(true);
      expect(reached(x, z), `fall ${k} lies out of reach at ${x}, ${z}`).toBe(true);
      expect(Math.hypot(x - one.bot[0], z - one.bot[1]), `fall ${k}`).toBeLessThanOrEqual(GUN.most + 1e-6);
      expect(gun.rounds).toBe(GUN.dropped);
    });
  });

  it('can be caught in the air on its way in at least 90 % of them', () => {
    let caught = 0;
    for (const one of falls) {
      const planned = launch(one).gun.spot;
      const { fight } = launch(one, planned);
      for (let step = 0; step < 600 && !fight.player.held; step++) {
        stepGuns(fight, STEP);
        takeGun(fight);
      }
      if (fight.events.find((event) => event.type === 'take')?.air) caught++;
    }
    console.log(`caught in the air: ${caught} of ${falls.length}`);
    expect(caught).toBeGreaterThanOrEqual(falls.length * 0.9);
  });

  it('flies up and towards the player, 40 % of the way, where nothing is in between', () => {
    const { gun, fight } = launch({ bot: [-2, -3], player: [-2, 3] });
    expect(gun.v[1]).toBe(GUN.rise);
    expect(gun.spot[0]).toBeCloseTo(-2, 1);
    expect(gun.spot[1]).toBeCloseTo(-3 + 6 * GUN.share, 1);
    expect(fight.events.find((event) => event.type === 'drop')).toMatchObject({ bot: 0, at: [-2, BOTS.hand, -3] });
  });
});

describe('nobody is ever stuck', () => {
  it('at any moment of 60 fights there is a gun in the hand, in the air or on floor within reach', () => {
    const reached = walkable();
    const near = ([x, , z]) => {
      for (let dx = -GUN.reach; dx <= GUN.reach; dx += 0.2) {
        for (let dz = -GUN.reach; dz <= GUN.reach; dz += 0.2) {
          if (Math.hypot(dx, dz) <= GUN.reach && isFree(FIRST_TRAIN, x + dx, z + dz) && reached(x + dx, z + dz)) return true;
        }
      }
      return false;
    };
    const lying = new Map();
    const within = (at) => {
      const key = at.join();
      if (!lying.has(key)) lying.set(key, near(at) && at[1] < PLAYER.height);
      return lying.get(key);
    };
    for (let seed = 1; seed <= 60; seed++) {
      const fight = createFight(FIRST_TRAIN, seed);
      const autopilot = createAutopilot(seed);
      const has = () => !!fight.player.held || fight.guns.some((gun) => gun.state !== 'lie' || within(gun.at));
      let good = true;
      playOut(fight, (now) => {
        good &&= has();
        return autopilot(now);
      });
      expect(good && has(), `seed ${seed}`).toBe(true);
    }
  // Sixty whole fights take longer than the usual limit on a loaded machine.
  }, 120000);
});
