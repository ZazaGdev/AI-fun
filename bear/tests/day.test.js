import { describe, expect, it } from 'vitest';
import { angleBetween, distanceTo, lookAt, viewDirection } from '../src/day/aim.js';
import { createDay, inSight } from '../src/day/day.js';
import { CHOMP, HAZARDS, KINDS, LENGTHS, PHASES, PLACE, STEPS_PER_SECOND } from '../src/day/numbers.js';
import { randomFrom } from '../src/place/noise.js';
import { madeUpPlayer, play } from './player.js';

const steps = (seconds) => Math.round(seconds * STEPS_PER_SECOND);
const away = { yaw: Math.PI, pitch: 0 };

function atFishing(seed, day = 1) {
  const game = createDay({ seed, day });
  while (game.state.phase !== 'bed') game.step();
  game.step({ press: true });
  while (game.state.phase !== 'fishing') game.step();
  return game;
}

function run(game, seconds, input = {}) {
  const events = [];
  for (let i = 0; i < steps(seconds); i++) events.push(...game.step(input));
  return events;
}

const sight = (thing) => lookAt(thing.place);

const bitten = (events) => events.some((e) => e.type === 'caught' || e.type === 'missed' || e.type === 'hazard');

// Up to the step in which the jaws shut, so that what comes after is counted from there.
function chompAt(game, kind) {
  while (game.state.phase === 'fishing') {
    const thing = game.state.things.find((t) => t.kind === kind && t.direction[1] < 0.3 && distanceTo(t.place) < 1.75 && inSight(t.place));
    if (thing && game.state.doing === 'free') {
      const aim = sight(thing);
      const events = [...game.step({ ...aim, press: true })];
      while (!bitten(events)) events.push(...game.step(aim));
      return events;
    }
    game.step();
  }
  throw new Error(`no ${kind} came within reach: pick another seed or day in this test`);
}

const of = (events, type) => events.find((e) => e.type === type);

describe('a day', () => {
  it('is the same to the last bit for the same inputs', () => {
    const record = () => {
      const game = createDay({ seed: 5, day: 4 });
      const player = madeUpPlayer(5);
      const log = [];
      while (game.state.phase !== 'card') {
        const events = game.step(player(game.state));
        if (events.length) log.push(JSON.stringify([game.state, events]));
      }
      return log;
    };
    expect(record()).toEqual(record());
  });

  it('throws the same whatever the player does', () => {
    const thrown = (input) => run(atFishing(3, 4), 15, input).filter((e) => e.type === 'throw').map((e) => [e.id, e.kind, e.place]);
    expect(thrown({ press: true, yaw: 0, pitch: 0 })).toEqual(thrown({}));
  });

  it('goes through the phases in order to the card, without a single press', () => {
    for (let day = 1; day <= 6; day++) {
      for (let seed = 1; seed <= 200; seed++) {
        const { phases, counts, state } = play(seed, day, null);
        expect(phases).toEqual(PHASES);
        expect(counts.timeUp).toBe(1);
        expect(state.caught).toBe(0);
      }
    }
  });

  it('wakes by itself after 8 s in bed and leaves the card only for next', () => {
    const game = createDay({ seed: 1, day: 2 });
    expect(of(game.step(), 'daybreak')).toEqual({ type: 'daybreak', day: 2 });
    while (game.state.phase !== 'bed') game.step();
    run(game, 7.9);
    expect(game.state.phase).toBe('bed');
    run(game, 0.2);
    expect(game.state.phase).toBe('stretch');
    while (game.state.phase !== 'card') game.step();
    expect(run(game, 20, { press: true })).toEqual([]);
    expect(of(run(game, 0.1, { next: true }), 'next')).toEqual({ type: 'next', day: 3 });
    expect(game.state.done).toBe(true);
  });

  it('catches the salmon that was clicked, holds it and takes the next press 0.55 s after', () => {
    const game = atFishing(2);
    const events = chompAt(game, 'salmon');
    const caught = of(events, 'caught');
    expect(caught.place).toHaveLength(3);
    expect(caught.speed).toBeGreaterThan(0);
    expect(game.state).toMatchObject({ doing: 'holding', caught: 1, combo: 1, belly: KINDS.salmon.belly });
    expect(of(run(game, CHOMP.hold), 'swallow').id).toBe(caught.id);
    expect(game.state.doing).toBe('recovering');
    run(game, CHOMP.afterHit - CHOMP.hold);
    expect(game.state.doing).toBe('free');
  });

  it('counts the golden fish as one of the ten', () => {
    const game = atFishing(4, 2);
    expect(of(chompAt(game, 'golden'), 'caught').kind).toBe('golden');
    expect(game.state).toMatchObject({ golden: 1, caught: 1, belly: KINDS.golden.belly });
    // Ten fish end the fishing, so each one is a tenth whatever its colour.
    expect([KINDS.salmon.belly, KINDS.golden.belly]).toEqual([0.1, 0.1]);
  });

  it('counts a combo from two on, and a miss ends it with 0.45 s to recover', () => {
    const game = atFishing(2);
    chompAt(game, 'salmon');
    expect(of(chompAt(game, 'salmon'), 'combo').combo).toBe(2);
    run(game, 0.6);
    game.step({ ...away, press: true });
    expect(of(run(game, CHOMP.lunge, away), 'missed')).toBeDefined();
    expect(game.state).toMatchObject({ doing: 'recovering', combo: 0, bestCombo: 2 });
    run(game, CHOMP.afterMiss - CHOMP.early - 0.05);
    expect(game.step({ ...away, press: true })).toEqual([]);
    expect(of(run(game, 0.3, away), 'press')).toBeUndefined();
  });

  it('keeps a press that comes a little early and uses it', () => {
    const game = atFishing(2);
    game.step({ ...away, press: true });
    run(game, CHOMP.lunge, away);
    run(game, CHOMP.afterMiss - 0.1, away);
    game.step({ ...away, press: true });
    expect(of(run(game, 0.15, away), 'press')).toBeDefined();
  });

  for (const kind of HAZARDS.kinds) {
    it(`loses the combo and some time to a ${kind}`, () => {
      const game = atFishing(2);
      chompAt(game, 'salmon');
      const events = chompAt(game, kind);
      expect(of(events, 'hazard').kind).toBe(kind);
      const doing = kind === 'crab' ? 'pinched' : 'dazed';
      expect(game.state).toMatchObject({ doing, combo: 0 });
      run(game, KINDS[kind].daze - 0.05);
      expect(game.state.doing).toBe(doing);
      expect(of(run(game, 0.1), 'recovered').from).toBe(doing);
      expect(game.state.doing).toBe('free');
    });
  }

  it('shortens a pinch by 0.25 s a press, at most twice', () => {
    const game = atFishing(2);
    chompAt(game, 'crab');
    const struggles = [0, 1, 2, 3].flatMap(() => [...game.step({ press: true })]).filter((e) => e.type === 'struggle');
    expect(struggles).toHaveLength(CHOMP.struggles);
    run(game, KINDS.crab.daze - CHOMP.struggles * CHOMP.struggle - 0.1);
    expect(game.state.doing).toBe('pinched');
    run(game, 0.15);
    expect(game.state.doing).toBe('free');
  });

  it('starts the sunset with the tenth fish, swallowed, and catches no eleventh', () => {
    const game = createDay({ seed: 1, day: 1 });
    const player = madeUpPlayer(1, { delay: 0.1, turn: 400, error: 0 });
    let full = 0;
    let fish = 0;
    while (game.state.phase !== 'sunset') {
      const events = game.step(player(game.state));
      fish += events.filter((e) => e.type === 'caught').length;
      if (of(events, 'bellyFull')) {
        full = game.state.time;
        expect(fish).toBe(10);
      }
    }
    expect(game.state).toMatchObject({ belly: 1, caught: 10, held: null, doing: 'free' });
    expect(game.state.time - full).toBeCloseTo(CHOMP.full, 5);
    expect(run(game, 3, { press: true }).filter((e) => e.type === 'caught' || e.type === 'press')).toEqual([]);
  });

  it('lets a bite begun in the last moment finish, and a fish in the jaws go down, before the time is up', () => {
    let hits = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const game = atFishing(seed);
      run(game, LENGTHS.fishing - 0.1);
      const thing = game.state.things.find((one) => inSight(one.place));
      const aim = thing ? sight(thing) : away;
      const events = [...game.step({ ...aim, press: true }), ...run(game, 1.5, aim)].map((e) => e.type);
      const [bitten, up] = [events.findIndex((type) => type === 'caught' || type === 'missed'), events.indexOf('timeUp')];
      expect(events, `seed ${seed}`).toContain('press');
      expect(bitten, `seed ${seed}`).toBeGreaterThan(0);
      expect(up, `seed ${seed}: see the end of fishing() in day.js`).toBeGreaterThan(bitten);
      if (events[bitten] !== 'caught') continue;
      hits++;
      expect(events.indexOf('swallow')).toBeLessThan(up);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('lets what misses the mouth fall into the pool or slide off the lip', () => {
    const game = atFishing(1, 3);
    const events = run(game, 30);
    const back = events.filter((e) => e.type === 'splash' && e.into);
    expect(back.length).toBeGreaterThan(10);
    for (const splash of back) expect(splash.place[1]).toBe(PLACE.pool);
    const slid = [];
    for (let seed = 1; seed <= 20; seed++) slid.push(...run(atFishing(seed, 3), 38).filter((e) => e.type === 'slide'));
    expect(slid.length).toBeGreaterThan(0);
    for (const slide of slid) expect(slide.place[1]).toBe(PLACE.lipHeight);
  });
});

const DEG = Math.PI / 180;
const FISH = ['salmon', 'golden'];
const visible = (game) => game.state.things.filter((t) => FISH.includes(t.kind) && !t.kept && inSight(t.place));

// The angle the rule measures, from the thing's own flight.
const offOf = (ray, thing) => Math.min(...[-1, 0, 1].map((k) => angleBetween(viewDirection(ray.yaw, ray.pitch),
  thing.place.map((v, i) => v + thing.direction[i] * thing.speed * k * CHOMP.around))));

function fishingDay(seed, day) {
  const game = atFishing(seed, day);
  const random = randomFrom(seed * 31 + day);
  return { game, random };
}

describe('the simple catch', () => {
  it('catches the fish of a click within 5 degrees of it, at any moment of its flight, within 0.35 s', () => {
    let clicks = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { game, random } = fishingDay(seed, 1 + (seed % 4));
      while (game.state.phase === 'fishing') {
        const fish = visible(game);
        if (game.state.doing !== 'free' || !fish.length || random() > 0.03 || game.state.belly >= 1) {
          game.step();
          continue;
        }
        const target = fish[Math.floor(random() * fish.length)];
        const at = lookAt(target.place);
        const [far, turn] = [random() * 5 * DEG, random() * Math.PI * 2];
        const ray = { yaw: at.yaw + (far * Math.cos(turn)) / Math.cos(at.pitch), pitch: at.pitch + far * Math.sin(turn) };
        const offs = new Map(fish.map((t) => [t.id, offOf(ray, t)]));
        const events = [...game.step({ ...ray, press: true })];
        const press = of(events, 'press');
        expect(press.id, `seed ${seed}`).not.toBeNull();
        if (press.id !== target.id) expect(offs.get(press.id), `seed ${seed}: another fish was taken`).toBeLessThanOrEqual(offs.get(target.id) + 0.5);
        expect(press.seconds).toBeGreaterThanOrEqual(CHOMP.quick - 0.01);
        expect(press.seconds).toBeLessThanOrEqual(CHOMP.slow + 0.01);
        events.push(...run(game, 0.35));
        expect(of(events, 'caught')?.id, `seed ${seed}: see kept in day.js and fly in air.js`).toBe(press.id);
        clicks++;
      }
    }
    expect(clicks).toBeGreaterThan(300);
  });

  it('misses with a click 40 degrees off every fish', () => {
    let clicks = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { game, random } = fishingDay(seed, 3);
      while (game.state.phase === 'fishing') {
        const things = game.state.things;
        const ray = { yaw: (random() - 0.5) * 2, pitch: (random() - 0.7) * 1.4 };
        if (game.state.doing !== 'free' || !things.length || random() > 0.05 || things.some((t) => offOf(ray, t) < 40)) {
          game.step();
          continue;
        }
        const events = [...game.step({ ...ray, press: true }), ...run(game, 0.2)];
        expect(of(events, 'missed'), `seed ${seed}`).toBeDefined();
        clicks++;
      }
    }
    expect(clicks).toBeGreaterThan(50);
  });

  it('catches with Space whatever fish is in sight, however far from the pointer', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { game } = fishingDay(seed, 2);
      while (!visible(game).length) game.step();
      const events = [...game.step({ yaw: 1.2, pitch: 0.5, press: true, anywhere: true }), ...run(game, 0.35)];
      expect(of(events, 'caught'), `seed ${seed}`).toBeDefined();
    }
  });

  it('keeps the fish of a click that comes while the last bite ends, and takes it as soon as the bear is free', () => {
    let kept = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { game } = fishingDay(seed, 4);
      while (!visible(game).some((t) => t.direction[1] > 0.7)) game.step();
      game.step({ ...away, press: true });
      // The miss, and then up to a little before the bear is free.
      run(game, CHOMP.lunge + CHOMP.afterMiss - CHOMP.early + 0.02 - 1 / STEPS_PER_SECOND);
      const fish = visible(game)[0];
      if (!fish) continue;
      const aim = lookAt(fish.place);
      expect([...game.step({ ...aim, press: true })].filter((e) => e.type === 'press')).toEqual([]);
      expect(fish.kept, `seed ${seed}`).toBe(true);
      // A second click neither takes it again nor gives it up.
      game.step({ ...aim, press: true });
      const events = run(game, 0.6);
      expect(of(events, 'press').id, `seed ${seed}`).toBe(fish.id);
      expect(of(events, 'caught').id, `seed ${seed}`).toBe(fish.id);
      expect(events.filter((e) => e.type === 'press')).toHaveLength(1);
      kept++;
    }
    expect(kept).toBeGreaterThan(5);
  });
});
