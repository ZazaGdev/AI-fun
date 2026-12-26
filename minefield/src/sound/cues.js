import { centreOf } from '../field/layout.js';
import { hash } from '../field/noise.js';
import { JERK, landsAt } from '../play/motion.js';
import { BELL, CASE, onBoard } from '../things/board-place.js';
import { BACK, TURN, digitsOf } from '../things/counter.js';
import { birdCalls, blastCues } from './blasts.js';
import { binsOf } from './rain.js';
import { SET, TIP_OVER } from '../things/flag-pose.js';
import { signLands } from '../things/sign-pose.js';

// Seconds by which a sound may be asked for before its movement, so that it is not late by a whole picture.
export const AHEAD = 0.03;
// A sound this late belongs to a movement that was not seen, after a hidden page.
export const LATE = 0.25;
const MOST_CLICKS = 10;

const squareAt = (square) => {
  const [x, z] = centreOf(square);
  return [x, 0, z];
};

export function createCues({ landings = () => [] } = {}) {
  let seen = null;
  let rained = 0;
  const moves = new WeakSet();
  const flags = new WeakMap();
  let pending = [];
  let board = null;
  let rung = null;
  let shown = null;
  let clicks = 0;

  const vary = (square, salt) => hash(square, salt, 401);
  const add = (name, at, place, square, salt, { gain = 1, spread = 0.14, variants = 0 } = {}) => {
    const full = variants ? `${name}${1 + Math.floor(vary(square, salt) * variants)}` : name;
    pending.push({ name: full, kind: name, at, place, gain, pace: 1 + (vary(square, salt + 1) - 0.5) * spread });
  };

  function sod(stage, square, move) {
    const here = squareAt(square);
    add('tear', move.start, here, square, 2, { variants: 3 });
    add('crumbs', move.start + 0.16, here, square, 4, { gain: 0.8, spread: 0.3 });
    add('thud', landsAt(move), move.slot.position.toArray(), square, 6, { variants: 3 });
    const number = stage.board.numberAt(square);
    if (number > 0) add('plate', signLands(move.start), here, square, 8, { variants: 3, spread: 0.1 });
    if (stage.board.state === 'lost' && stage.board.isMine(square)) add('clack', move.clack ?? move.start + JERK, here, square, 10, { spread: 0.08, gain: move.clack === undefined ? 0.45 : 1 });
  }

  function blasts(stage) {
    if (stage.blasts !== seen) {
      seen = stage.blasts;
      rained = 0;
      pending.push(...blastCues(seen, stage.board.seed), ...birdCalls(seen, stage.board.seed));
      for (const [square, jolt] of stage.jolts) {
        const { thrown } = jolt;
        if (thrown) add('thud', thrown.at + thrown.duration, thrown.position.toArray(), square, 24, { gain: 0.7, variants: 3 });
      }
    }
    // Once a blast is due its paths are all worked out (blast/earth.js), not before.
    for (; rained < seen.length && seen[rained].at <= stage.now; rained++) {
      const plates = [...stage.moves.keys()].filter((square) => stage.board.isOpen(square) && stage.board.numberAt(square) > 0);
      for (const bin of binsOf(landings(rained, seen[rained]), plates)) {
        pending.push({ name: 'rain', kind: 'rain', at: bin.at, place: [bin.x, 0, bin.z], bin, seed: stage.board.seed + rained });
      }
    }
  }

  function flag(stage, square, entry) {
    let heard = flags.get(entry);
    const here = squareAt(square);
    if (!heard) {
      heard = {};
      flags.set(entry, heard);
      add('flag-in', entry.from + SET.falls, here, square, 12, { spread: 0.08 });
      add('cloth', entry.from + SET.falls + 0.04, here, square, 14, { gain: 0.6, spread: 0.2 });
    }
    if (entry.gone !== undefined && !heard.gone) {
      heard.gone = true;
      add('flag-out', entry.gone, here, square, 16, { spread: 0.1 });
      add('cloth', entry.gone + 0.05, here, square, 18, { gain: 0.5, spread: 0.2 });
    }
    if (entry.falls !== undefined && !heard.falls) {
      heard.falls = true;
      add('cloth', entry.falls + 0.1, here, square, 20, { gain: 0.8 });
      add('thud', entry.falls + TIP_OVER.time, here, square, 22, { gain: 0.3, variants: 3 });
    }
  }

  function click(counter, at) {
    const k = clicks++;
    const place = onBoard(counter ? CASE.u : -CASE.u, CASE.v, CASE.deep);
    // Ten pitches in turn, so that no two of the last ten clicks are the same one.
    pending.push({ name: `drum${1 + (k % 3)}`, kind: 'drum', at, place, gain: 1, pace: 1 + ((k % 10) - 4.5) * 0.016 });
  }

  function counters(values, now) {
    values.forEach((value, c) => {
      const was = shown[c];
      if (value === was) return;
      if (Math.abs(value - was) === 1) {
        const from = digitsOf(was);
        // A drum falls into its catch near the end of its turn; the higher ones are taken along later (things/counter.js).
        digitsOf(value).forEach((face, i) => face !== from[i] && click(c, now + TURN * (i === 2 ? 0.75 : 0.875)));
        return;
      }
      const count = Math.min(MOST_CLICKS, Math.abs(value - was));
      for (let k = 0; k < count; k++) click(c, now + BACK * (0.35 + (0.65 * (k + 1)) / count));
    });
    shown = values;
  }

  return {
    take(stage) {
      let hush = false;
      if (stage.board !== board) {
        hush = board !== null;
        board = stage.board;
        pending = [];
      }
      for (const [square, move] of stage.moves) {
        if (moves.has(move)) continue;
        moves.add(move);
        sod(stage, square, move);
      }
      for (const [square, entry] of stage.flags) flag(stage, square, entry);
      blasts(stage);
      if (stage.rung !== rung) {
        rung = stage.rung;
        if (rung !== null) pending.push({ name: 'bell', kind: 'bell', at: rung, place: BELL.pivot, gain: 1, pace: 1 });
      }
      const values = [board.counter, stage.seconds];
      shown ??= values;
      counters(values, stage.now);
      const due = [];
      pending = pending.filter((cue) => {
        if (cue.at > stage.now + AHEAD) return true;
        if (cue.at >= stage.now - LATE) due.push(cue);
        return false;
      });
      return { hush, cues: due };
    },
  };
}
