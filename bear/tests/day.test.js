import { describe, expect, it } from 'vitest';
import { lookAt } from '../src/day/aim.js';
import { createDay } from '../src/day/day.js';
import { CHOMP, HAZARDS, KINDS, LENGTHS, PHASES, PLACE, STEPS_PER_SECOND } from '../src/day/numbers.js';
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

const sight = (thing) => lookAt(thing.place.map((v, i) => v + thing.direction[i] * thing.speed * CHOMP.lunge));

function chompAt(game, kind) {
  while (game.state.phase === 'fishing') {
    const thing = game.state.things.find((t) => t.kind === kind && t.direction[1] < 0.3 && Math.hypot(...t.place) < 1.75);
    if (thing && game.state.doing === 'free') {
      const events = [...game.step({ ...sight(thing), press: true })];
      for (let i = 0; i < steps(CHOMP.lunge); i++) events.push(...game.step(sight(thing)));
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

  it('catches the salmon in view 0.10 s after the press, holds it and takes the next press 0.55 s after', () => {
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
      const thing = game.state.things.find((one) => Math.hypot(...one.place) < 1.9);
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
