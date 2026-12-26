import { describe, expect, it } from 'vitest';
import { createGame, REPLAY_AFTER } from '../src/play/loop.js';
import { SEED } from '../src/sim/feel.js';
import { LEVELS } from '../src/sim/levels/index.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { READING_ROOM } from '../src/sim/levels/reading-room.js';
import { shortestWin } from '../scripts/fights.mjs';

const STILL = { forward: 0, strafe: 0, yaw: 0, pitch: 0 };

function win(game) {
  const { inputs } = shortestWin(6, game.level);
  const script = (step) => inputs[Math.min(step, inputs.length - 1)];
  for (let frame = 0; frame < 20000 && game.mode === 'playing'; frame++) game.frame(1 / 60, STILL, null, script);
  expect(game.mode, `${game.level.name} was not won`).toBe('replay');
  return game;
}

const watch = (game) => {
  for (let frame = 0; frame < 20000 && game.mode === 'replay'; frame++) game.frame(1 / 60, STILL);
  expect(game.mode).toBe('after');
};

const begun = () => {
  const game = createGame();
  game.begin();
  return game;
};

const at = (game) => [game.level.name, game.mode, game.fight.steps];

describe('from one place to the next', () => {
  it('goes from the first train to the reading room and from there back, by a click after a win', () => {
    expect(LEVELS).toEqual([FIRST_TRAIN, READING_ROOM]);
    const game = begun();
    expect(at(game)).toEqual(['First train', 'playing', 0]);
    for (const next of ['Reading room', 'First train']) {
      win(game);
      watch(game);
      expect(game.click()).toBe(true);
      expect(at(game)).toEqual([next, 'playing', 0]);
    }
  });

  it('goes on by a click during the replay too, but not in its first 0.6 s', () => {
    const game = win(begun());
    game.frame(0.2, STILL);
    game.click();
    expect([game.level.name, game.mode]).toEqual(['First train', 'replay']);
    for (let i = 0; i < 4; i++) game.frame(0.2, STILL);
    game.click();
    expect(at(game)).toEqual(['Reading room', 'playing', 0]);
    expect(REPLAY_AFTER).toBeGreaterThan(0);
  });

  it('plays the same place again with R, also after a win, and records its replay for that place', () => {
    const game = win(begun());
    watch(game);
    game.click();
    win(game);
    expect(game.replay.fight.level).toBe(READING_ROOM);
    for (let frame = 0; frame < 20000 && game.mode === 'replay'; frame++) game.frame(1 / 60, STILL);
    expect(game.replay.fight.events).toEqual(game.first.events);
    game.restart();
    expect(at(game)).toEqual(['Reading room', 'playing', 0]);
    expect(game.fight.player.held).toEqual({ kind: 'book', rounds: 0 });
  });

  it('plays the same place again after a hit', () => {
    const game = createGame(SEED, [READING_ROOM, FIRST_TRAIN]);
    game.begin();
    for (let i = 0; i < 4000 && game.mode === 'playing'; i++) game.frame(1 / 60, { ...STILL, strafe: Math.floor(i / 30) % 2 ? -1 : 1 });
    expect(game.mode).toBe('dead');
    for (let i = 0; i < 3; i++) game.frame(0.2, STILL);
    game.click();
    expect(at(game)).toEqual(['Reading room', 'playing', 0]);
  });
});
