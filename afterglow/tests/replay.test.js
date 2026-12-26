import { describe, expect, it } from 'vitest';
import { createGame, PRESS_KEPT, REPLAY_AFTER } from '../src/play/loop.js';
import { createReplay, directionAt, SMOOTH } from '../src/play/replay.js';
import { PLAYER, SEED, STEP } from '../src/sim/feel.js';
import { shortestWin } from '../scripts/fights.mjs';

const win = shortestWin(6);
const STILL = { forward: 0, strafe: 0, yaw: 0, pitch: 0 };
const AHEAD = { yaw: 0, pitch: 0 };

function played(inputs = win.inputs) {
  const game = createGame();
  game.begin();
  const script = (step) => inputs[Math.min(step, inputs.length - 1)];
  for (let frame = 0; frame < 20000 && game.mode === 'playing'; frame++) game.frame(1 / 60, STILL, null, script);
  return game;
}

function toEnd(replay, frame = 1 / 60) {
  let real = 0;
  while (!replay.done && real < 600) {
    replay.advance(frame);
    real += frame;
  }
  return real;
}

describe('the replay', () => {
  it('runs the recorded inputs alone and makes the same events', () => {
    const game = played();
    expect(game.mode).toBe('replay');
    expect(game.first.over).toBe('won');
    toEnd(game.replay);
    expect(game.replay.fight).not.toBe(game.first);
    expect(game.replay.fight.events).toEqual(game.first.events);
  });

  it('is a different fight when one input is changed', () => {
    const game = played();
    const shot = game.record.findIndex((input) => input.trigger);
    const changed = game.record.map((input, i) => (i === shot ? { ...input, yaw: input.yaw + 0.01 } : input));
    const replay = createReplay(changed, SEED);
    toEnd(replay);
    expect(replay.fight.events).not.toEqual(game.first.events);
  });

  it('lasts as long as the world time of the fight, whatever the player took', () => {
    const game = played();
    const real = toEnd(game.replay);
    expect(game.first.time).toBeGreaterThanOrEqual(game.first.wonAt + REPLAY_AFTER);
    expect(Math.abs(real / game.first.time - 1)).toBeLessThan(0.05);
    expect(game.score.light).toBe(game.first.wonAt);
    expect(game.score.real).toBeGreaterThan(game.score.light);
  });

  it('looks exactly where each shot went, and smoothly between', () => {
    const game = played();
    const { track } = game.replay;
    expect(track.shots.length).toBeGreaterThan(3);
    for (const shot of track.shots) {
      const seen = directionAt(track, shot.time);
      expect(seen.yaw).toBeCloseTo(shot.yaw, 9);
      expect(seen.pitch).toBeCloseTo(shot.pitch, 9);
    }
    let most = 0;
    for (let time = 0.1; time < track.end - 0.1; time += 0.002) {
      most = Math.max(most, Math.abs(directionAt(track, time + 0.002).yaw - directionAt(track, time).yaw));
    }
    expect(most).toBeLessThan(0.25);
    expect(SMOOTH.half).toBe(0.09);
  });
});

describe('the button', () => {
  const start = () => {
    const game = createGame();
    game.begin();
    return game;
  };
  const shots = (game) => game.fight.events.filter((event) => event.type === 'shot' && event.by === 'player').length;
  const walking = { ...STILL, strafe: 1 };

  it('fires once a press, also when held', () => {
    const game = start();
    game.frame(STEP, walking, AHEAD);
    for (let i = 0; i < 300; i++) game.frame(STEP, walking);
    expect(shots(game)).toBe(1);
  });

  it('counts a press shortly before the weapon is ready, and drops an earlier one', () => {
    for (const [early, fired] of [[PRESS_KEPT - 0.04, 2], [PRESS_KEPT + 0.08, 1]]) {
      const game = start();
      game.frame(STEP, walking, AHEAD);
      // Walking to and fro, because only at full rate does the reload take its own length in real time.
      let flip = 0;
      while (game.fight.player.cooldown > early) game.frame(STEP, { ...STILL, strafe: Math.floor(flip++ / 40) % 2 ? -1 : 1 });
      game.frame(STEP, walking, AHEAD);
      for (let i = 0; i < 60; i++) game.frame(STEP, walking);
      expect(shots(game)).toBe(fired);
    }
  });

  it('sends the shot where the player looked at the press, and one that waited where they look by then', () => {
    const yawOf = (game) => game.record.filter((input) => input.trigger).map((input) => input.yaw);
    const game = start();
    game.frame(STEP / 2, walking, { yaw: 0.2, pitch: 0 });
    game.frame(STEP * 2, { ...walking, yaw: 0.3 });
    expect(yawOf(game)).toEqual([0.2]);
    let flip = 0;
    while (game.fight.player.cooldown > 0.05) game.frame(STEP, { ...STILL, strafe: Math.floor(flip++ / 40) % 2 ? -1 : 1 });
    game.frame(STEP, { ...walking, yaw: 0.5 }, { yaw: 0.5, pitch: 0 });
    for (let i = 0; i < 60; i++) game.frame(STEP, { ...walking, yaw: 0.7 });
    expect(yawOf(game)).toEqual([0.2, 0.7]);
  });

  it('does not fire when the click goes on after a pause', () => {
    const game = start();
    game.frame(0.1, STILL);
    game.pause();
    expect(game.click()).toBe(true);
    expect(game.mode).toBe('playing');
    for (let i = 0; i < 60; i++) game.frame(STEP, STILL);
    expect(shots(game)).toBe(0);
  });

  it('throws an empty gun at once, without waiting for it to be ready', () => {
    const game = start();
    game.fight.player.held = { rounds: 1 };
    game.frame(STEP, walking, AHEAD);
    game.frame(STEP, walking);
    game.frame(STEP, walking, AHEAD);
    game.frame(STEP, walking);
    expect(game.fight.events.map((event) => event.type)).toContain('throw');
  });

  it('throws on a press of the right button, records it where it was pressed and plays it again', () => {
    const game = start();
    game.frame(STEP, walking, { yaw: 0.2, pitch: -0.1, throw: true });
    for (let i = 0; i < 200; i++) game.frame(STEP, walking);
    const thrown = game.record.filter((input) => input.throw);
    expect(thrown).toHaveLength(1);
    expect([thrown[0].yaw, thrown[0].pitch, thrown[0].trigger]).toEqual([0.2, -0.1, false]);
    expect(game.fight.events.filter((event) => event.type === 'throw')).toHaveLength(1);
    expect(shots(game)).toBe(0);

    const replay = createReplay(game.record, SEED);
    toEnd(replay);
    expect(replay.fight.events).toEqual(game.first.events);
    const at = game.first.events.find((event) => event.type === 'throw').time;
    const seen = directionAt(replay.track, at);
    expect([seen.yaw, seen.pitch]).toEqual([expect.closeTo(0.2, 9), expect.closeTo(-0.1, 9)]);
  });

  it('does not wait for the gun to be ready before it leaves the hand', () => {
    const game = start();
    game.frame(STEP, walking, AHEAD);
    game.frame(STEP, walking);
    expect(game.fight.player.cooldown).toBeGreaterThan(0);
    game.frame(STEP, walking, { ...AHEAD, throw: true });
    expect(game.fight.events.map((event) => event.type)).toContain('throw');
  });

  // Whoever is still clicking when the last bot falls would else never see the replay or the score.
  it('leaves a replay running for its first 0.6 s, and R skips it at once', () => {
    const early = played();
    early.frame(0.2, STILL);
    expect(early.click()).toBe(true);
    expect(early.mode, 'a click must count only after 0.6 s of the replay: see click() in src/play/loop.js').toBe('replay');
    early.frame(0.25, STILL);
    early.frame(0.2, STILL);
    expect(early.click()).toBe(true);
    expect([early.mode, early.fight.steps]).toEqual(['playing', 0]);

    const skipped = played();
    skipped.restart();
    expect([skipped.mode, skipped.fight.steps]).toEqual(['playing', 0]);
  });

  it('begins a new try after a hit, and R does at once', () => {
    const game = start();
    for (let i = 0; i < 4000 && game.mode === 'playing'; i++) game.frame(1 / 60, { ...STILL, strafe: Math.floor(i / 30) % 2 ? -1 : 1 });
    expect(game.mode).toBe('dead');
    const { time } = game.fight;
    game.frame(1, walking);
    expect(game.fight.time).toBe(time);
    game.restart();
    expect([game.mode, game.fight.steps]).toEqual(['playing', 0]);
  });

  it('lets no time pass while paused', () => {
    const game = start();
    game.frame(0.1, walking);
    game.pause();
    const { steps } = game.fight;
    game.frame(0.2, walking);
    expect(game.fight.steps).toBe(steps);
    expect(PLAYER.reload).toBeGreaterThan(PRESS_KEPT);
  });
});
