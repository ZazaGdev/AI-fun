import { createRandom } from './random.js';

export const BEGINNER = { columns: 9, rows: 9, mines: 10 };
export const LONGEST = 999;

export function createBoard({ columns, rows, mines, seed }) {
  const size = columns * rows;
  if (!(mines >= 1 && mines < size)) throw new Error(`${mines} mines do not fit on ${columns} by ${rows} squares: ask for 1 to ${size - 1}.`);
  const open = new Array(size).fill(false);
  const flagged = new Array(size).fill(false);
  let mined = null;
  let numbers = null;
  let state = 'fresh';
  let left = size - mines;
  let flags = 0;
  let hit = null;

  const columnOf = (i) => i % columns;
  const rowOf = (i) => Math.floor(i / columns);
  const apart = (a, b) => Math.hypot(columnOf(a) - columnOf(b), rowOf(a) - rowOf(b));
  const over = () => state === 'won' || state === 'lost';

  function around(i) {
    const found = [];
    for (let row = rowOf(i) - 1; row <= rowOf(i) + 1; row++) {
      for (let column = columnOf(i) - 1; column <= columnOf(i) + 1; column++) {
        const at = row * columns + column;
        if (at !== i && row >= 0 && row < rows && column >= 0 && column < columns) found.push(at);
      }
    }
    return found;
  }

  function lay(first) {
    const random = createRandom(seed);
    const near = new Set([first, ...around(first)]);
    const every = [...Array(size).keys()];
    const far = every.filter((i) => !near.has(i));
    // On a board too full for an empty first area only the clicked square itself is kept free.
    const places = far.length >= mines ? far : every.filter((i) => i !== first);
    for (let k = 0; k < mines; k++) {
      const pick = k + Math.floor(random() * (places.length - k));
      [places[k], places[pick]] = [places[pick], places[k]];
    }
    mined = new Array(size).fill(false);
    for (const i of places.slice(0, mines)) mined[i] = true;
    numbers = every.map((i) => around(i).filter((j) => mined[j]).length);
  }

  function lose(at, events) {
    state = 'lost';
    hit = at;
    const others = [...Array(size).keys()].filter((i) => mined[i] && !flagged[i] && i !== at);
    others.sort((a, b) => apart(a, at) - apart(b, at) || a - b);
    const wrong = [...Array(size).keys()].filter((i) => flagged[i] && !mined[i]);
    events.push({ type: 'lost', at, mines: [at, ...others], wrong });
  }

  function win(events) {
    state = 'won';
    const last = [...Array(size).keys()].filter((i) => mined[i] && !flagged[i]);
    for (const i of last) flagged[i] = true;
    flags = mines;
    events.push({ type: 'won', flags: last });
  }

  function spread(starts, events) {
    const ring = new Map();
    let edge = starts.filter((i) => !open[i] && !flagged[i]);
    for (let far = 0; edge.length; far++) {
      const next = [];
      for (const i of edge) {
        if (open[i]) continue;
        open[i] = true;
        left--;
        ring.set(i, far);
        if (numbers[i] === 0) next.push(...around(i).filter((j) => !open[j] && !flagged[j]));
      }
      edge = next;
    }
    if (ring.size) events.push({ type: 'open', squares: [...ring].map(([at, far]) => ({ at, far, number: numbers[at] })) });
    if (left === 0) win(events);
  }

  function openSquares(squares, events) {
    const bad = squares.find((i) => mined[i] && !flagged[i] && !open[i]);
    if (bad === undefined) spread(squares, events);
    else lose(bad, events);
    return events;
  }

  return {
    columns,
    rows,
    mines,
    seed,
    get state() { return state; },
    get counter() { return mines - flags; },
    get hit() { return hit; },
    around,
    isOpen: (i) => open[i],
    isFlagged: (i) => flagged[i],
    // Told only when the square is open or the game is over, so that nothing outside can give a mine away.
    numberAt: (i) => (open[i] ? numbers[i] : null),
    isMine: (i) => (over() ? mined[i] : null),
    open(i) {
      if (over() || flagged[i]) return [];
      if (open[i]) {
        const near = around(i);
        const marked = near.filter((j) => flagged[j]).length;
        const closed = near.filter((j) => !open[j] && !flagged[j]);
        return numbers[i] > 0 && marked === numbers[i] && closed.length ? openSquares(closed, []) : [];
      }
      const events = [];
      if (state === 'fresh') {
        lay(i);
        state = 'playing';
        events.push({ type: 'begun', at: i });
      }
      return openSquares([i], events);
    },
    flag(i) {
      if (over() || open[i]) return [];
      flagged[i] = !flagged[i];
      flags += flagged[i] ? 1 : -1;
      return [{ type: flagged[i] ? 'flag' : 'unflag', at: i }];
    },
  };
}

export function createClock() {
  let seconds = 0;
  let running = false;
  return {
    get shown() { return Math.min(LONGEST, Math.floor(seconds + 1e-9)); },
    get running() { return running; },
    start() { running = true; },
    stop() { running = false; },
    reset() {
      seconds = 0;
      running = false;
    },
    pass(dt) {
      if (running) seconds = Math.min(LONGEST, seconds + dt);
    },
  };
}
