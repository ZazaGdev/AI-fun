import { createBoard, createClock, BEGINNER } from '../rules/board.js';
import { joltAt, joltPlan } from '../blast/jolt.js';
import { blastsOf, stillGoing } from '../blast/script.js';
import { PER_SIDE } from '../field/heaps.js';
import { SQUARES, columnOf } from '../field/layout.js';
import { POSE } from '../field/sod-pose.js';
import { RING, WAVE_LONGEST, flightOf, landsAt, poseOf } from './motion.js';
import { WON_APART } from '../things/flag-pose.js';

const HOVER = 0.015;

export function createStage({ slots, seed }) {
  const clock = createClock();
  const moves = new Map();
  const flags = new Map();
  const lift = new Float32Array(SQUARES);
  let board = createBoard({ ...BEGINNER, seed });
  const one = new Float32Array(POSE);
  let now = 0;
  let hover = -1;
  let rung = null;
  let blown = 0;
  let blasts = [];
  let jolts = new Map();
  const used = [0, 0];

  function fly(square, start) {
    const column = columnOf(square);
    let side = column < 4 ? 0 : column > 4 ? 1 : used[0] <= used[1] ? 0 : 1;
    if (used[side] >= PER_SIDE) side = 1 - side;
    if (used[side] >= PER_SIDE) return;
    const index = side * PER_SIDE + used[side]++;
    moves.set(square, flightOf(board.seed, square, start, slots[index], index));
  }

  function blow(event) {
    blown = event.mines.length;
    blasts = blastsOf({ mines: event.mines, hit: event.at, seed: board.seed, start: now });
    for (const blast of blasts) fly(blast.square, blast.torn);
    jolts = joltPlan({
      seed: board.seed,
      blasts,
      lying: (square) => !board.isOpen(square) && !moves.has(square),
      flagged: (square) => board.isFlagged(square),
      numbered: (square) => board.isOpen(square) && board.numberAt(square) > 0,
    });
    const move = moves.get(event.at);
    if (move) move.clack = now;
  }

  function play(events) {
    for (const event of events) {
      if (event.type === 'begun') clock.start();
      if (event.type === 'flag') flags.set(event.at, { from: now });
      if (event.type === 'unflag' && flags.has(event.at)) flags.get(event.at).gone = now;
      if (event.type === 'won') event.flags.forEach((square, k) => flags.set(square, { from: now + k * WON_APART }));
      if (event.type === 'lost') for (const square of event.wrong) if (flags.has(square)) flags.get(square).falls = now;
      if (event.type === 'open') {
        for (const { at, far } of [...event.squares].sort((a, b) => a.far - b.far || a.at - b.at)) fly(at, now + Math.min(WAVE_LONGEST, far * RING));
      }
      if (event.type === 'won' || event.type === 'lost') clock.stop();
      if (event.type === 'lost') blow(event);
    }
    return events;
  }

  return {
    moves,
    flags,
    get board() { return board; },
    get now() { return now; },
    get hover() { return hover; },
    get seconds() { return clock.shown; },
    get rung() { return rung; },
    get blown() { return blown; },
    get blasts() { return blasts; },
    get going() { return stillGoing(blasts, now); },
    get jolts() { return jolts; },
    ring() {
      rung = now;
    },
    open: (square) => play(board.open(square)),
    flag: (square) => play(board.flag(square)),
    point(square) {
      hover = square;
    },
    restart(next) {
      board = createBoard({ ...BEGINNER, seed: next });
      clock.reset();
      moves.clear();
      flags.clear();
      lift.fill(0);
      used.fill(0);
      blasts = [];
      jolts = new Map();
    },
    pass(seconds) {
      now += seconds;
      clock.pass(seconds);
      const share = 1 - Math.exp(-seconds * 18);
      const playing = board.state === 'fresh' || board.state === 'playing';
      for (let square = 0; square < SQUARES; square++) {
        const wanted = playing && square === hover && !board.isOpen(square) ? HOVER : 0;
        lift[square] += (wanted - lift[square]) * share;
      }
    },
    write(array) {
      for (let square = 0; square < SQUARES; square++) {
        poseOf(square, now, moves.get(square), lift[square], one);
        one[10] = one[11] = 0;
        const jolt = jolts.get(square);
        if (jolt && now > jolt.hits[0].at) joltAt(jolt, now, one);
        array.set(one, square * POSE);
      }
    },
    // 0 to 1 as the sod leaves its square, and 1 more once it lies on the heap: the grass goes down before the crumbs show.
    taken(array) {
      array.fill(0);
      for (const move of moves.values()) array[move.index] = Math.min(1, Math.max(0, (now - move.start) * 4)) + (now >= landsAt(move) ? 1 : 0);
    },
    inAir: () => [...moves.values()].filter((move) => now < landsAt(move)).length,
  };
}
