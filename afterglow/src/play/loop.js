import { SEED, STEP } from '../sim/feel.js';
import { createFight } from '../sim/fight.js';
import { LEVELS } from '../sim/levels/index.js';
import { createReplay } from './replay.js';
import { keep, shownOf } from './shown.js';

export const PRESS_KEPT = 0.15;
export const REPLAY_AFTER = 0.7;
const MOST_FRAME = 0.25;
const DEAF_AFTER_HIT = 0.35;
const DEAF_IN_REPLAY = 0.6;
// The white page between two places: seconds to come up, to stay at least and to give way.
export const PAGE = { up: 0.25, stays: 1.1, gives: 0.35 };

export function createGame(seed = SEED, levels = LEVELS, { from = 0 } = {}) {
  let place = from;
  let fight = createFight(levels[place], seed);
  let mode = 'start';
  let record = [];
  let before = keep(fight);
  let owed = 0;
  let pending = null;
  let replay = null;
  let score = null;
  let wonSteps = 0;
  let ahead = 0;
  let deadFor = 0;
  let aim = { yaw: 0, pitch: 0 };
  let paged = 0;
  let halted = false;

  function again() {
    fight.restart();
    mode = 'playing';
    record = [];
    before = keep(fight);
    owed = 0;
    pending = null;
    replay = null;
    score = null;
    wonSteps = 0;
    deadFor = 0;
  }

  function onward() {
    place = (place + 1) % levels.length;
    if (fight.level !== levels[place]) fight = createFight(levels[place], seed);
    again();
    mode = 'page';
    paged = 0;
    halted = false;
  }

  function step(input) {
    before = keep(fight);
    record.push(input);
    return fight.step(input);
  }

  function playStep(input, script) {
    if (script) {
      aim = script(fight.steps);
      return finish(step(aim));
    }
    const { forward = 0, strafe = 0 } = input;
    let { yaw, pitch } = input;
    let trigger = false;
    let toss = false;
    if (pending) {
      if (pending.at.throw) {
        toss = true;
        ({ yaw, pitch } = pending.at);
        pending = null;
      } else if (fight.player.cooldown <= 0 || fight.player.held?.rounds === 0) {
        trigger = true;
        // A press that had to wait for the weapon goes where the player looks by then.
        if (!pending.waited) ({ yaw, pitch } = pending.at);
        pending = null;
      } else if ((pending.waited += STEP) > PRESS_KEPT) pending = null;
    }
    finish(step({ forward, strafe, yaw, pitch, trigger, throw: toss }));
  }

  function finish() {
    if (fight.over === 'won' && !wonSteps) {
      wonSteps = fight.steps;
      ahead = fight.time;
    }
  }

  // After the win nothing can hurt and there is nothing left to wait for, so the world runs on at its own speed instead of crawling while the player looks.
  function afterStep({ yaw, pitch }) {
    ahead += STEP;
    while (fight.time < ahead) step({ forward: 0, strafe: 0, yaw, pitch, trigger: false });
  }

  function startReplay() {
    score = { real: wonSteps * STEP, light: fight.wonAt };
    replay = createReplay(record, seed, fight.level);
    mode = 'replay';
  }

  return {
    get mode() { return mode; },
    get level() { return fight.level; },
    get fight() { return replay?.fight ?? fight; },
    get first() { return fight; },
    get record() { return record; },
    get replay() { return replay; },
    get score() { return score; },
    get paged() { return paged; },
    get following() { return levels[(place + 1) % levels.length]; },
    begin() {
      if (mode === 'start') mode = 'playing';
    },
    pause() {
      if (mode === 'playing') mode = 'paused';
      // Or an Esc on the page would leave the fight running with a loose pointer behind it.
      if (mode === 'page') halted = true;
      pending = null;
    },
    resume() {
      if (mode === 'paused') mode = 'playing';
    },
    restart() {
      if (mode !== 'start' && mode !== 'page') again();
    },
    // True when the click was a command and so must not fire.
    click() {
      if (mode === 'start') this.begin();
      else if (mode === 'page') return true;
      else if (mode === 'paused') this.resume();
      else if (mode === 'after') onward();
      else if (mode === 'replay') {
        if (replay.clock > DEAF_IN_REPLAY) onward();
      } else if (mode === 'dead') {
        if (deadFor > DEAF_AFTER_HIT) again();
      } else return false;
      return true;
    },
    frame(dt, input, press = null, script = null) {
      const real = Math.min(MOST_FRAME, Math.max(0, dt));
      aim = { yaw: input.yaw, pitch: input.pitch };
      if (press && mode === 'playing' && !fight.over) pending = { at: press, waited: 0 };
      if (mode === 'dead') deadFor += real;
      if (mode === 'page') {
        paged += real;
        if (paged >= PAGE.up + PAGE.stays + PAGE.gives) mode = halted ? 'paused' : 'playing';
        return;
      }
      if (mode === 'replay') {
        replay.advance(real);
        if (replay.done) mode = 'after';
        return;
      }
      if (mode !== 'playing') return;
      owed += real;
      while (owed >= STEP - 1e-9 && mode === 'playing') {
        owed -= STEP;
        if (fight.over === 'won') afterStep(aim);
        else playStep(input, script);
        if (fight.over === 'dead') {
          mode = 'dead';
          owed = 0;
        } else if (fight.over === 'won' && fight.time >= fight.wonAt + REPLAY_AFTER) startReplay();
      }
    },
    shown() {
      if (replay) return replay.shown();
      const share = mode === 'playing' ? Math.min(1, Math.max(0, owed / STEP)) : 1;
      return { ...shownOf(fight, before, share), ...aim };
    },
  };
}
