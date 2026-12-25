import { describe, expect, it } from 'vitest';
import { BEGINNER, createBoard, createClock, LONGEST } from '../src/rules/board.js';
import { createRandom } from '../src/rules/random.js';

const BOARDS = 2000;
const every = (board) => [...Array(board.columns * board.rows).keys()];
const fresh = (seed, size = BEGINNER) => createBoard({ ...size, seed });

// The mines are told only after the end, so a second board with the same seed and first click is lost on purpose to learn them.
function minesOf(seed, first, size = BEGINNER) {
  const board = fresh(seed, size);
  board.open(first);
  for (const i of every(board)) {
    if (board.state !== 'playing') break;
    if (!board.isOpen(i)) board.open(i);
  }
  return every(board).map((i) => board.isMine(i));
}

function countAround(mined, columns, rows, i) {
  let count = 0;
  mined.forEach((mine, j) => {
    const dx = Math.abs((i % columns) - (j % columns));
    const dy = Math.abs(Math.floor(i / columns) - Math.floor(j / columns));
    if (mine && Math.max(dx, dy) === 1) count++;
  });
  return count;
}

function areaOf(numbers, mined, columns, rows, first) {
  const seen = new Set();
  const visit = (column, row) => {
    const i = row * columns + column;
    if (column < 0 || row < 0 || column >= columns || row >= rows || seen.has(i) || mined[i]) return;
    seen.add(i);
    if (numbers[i] !== 0) return;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) visit(column + dx, row + dy);
  };
  visit(first % columns, Math.floor(first / columns));
  return seen;
}

describe('a new board', () => {
  it(`is right on ${BOARDS} boards: mines, first click, numbers and the area that opens by itself`, () => {
    const { columns, rows, mines } = BEGINNER;
    for (let seed = 1; seed <= BOARDS; seed++) {
      const first = Math.floor(createRandom(seed * 7919)() * columns * rows);
      const mined = minesOf(seed, first);
      const numbers = mined.map((_, i) => countAround(mined, columns, rows, i));
      expect(mined.filter(Boolean)).toHaveLength(mines);
      expect(mined[first]).toBe(false);
      expect(numbers[first]).toBe(0);
      const board = fresh(seed);
      const [begun, opened] = board.open(first);
      expect(begun).toEqual({ type: 'begun', at: first });
      const area = areaOf(numbers, mined, columns, rows, first);
      expect(new Set(opened.squares.map((square) => square.at))).toEqual(area);
      for (const { at, number } of opened.squares) expect(number).toBe(numbers[at]);
      for (const i of every(board)) expect(board.isOpen(i)).toBe(area.has(i));
    }
  });

  it('is the same for the same seed and another for another', () => {
    expect(minesOf(5, 40)).toEqual(minesOf(5, 40));
    expect(minesOf(5, 40)).not.toEqual(minesOf(6, 40));
  });

  it('keeps at least the first square free when it is too full for more', () => {
    for (let seed = 1; seed < 200; seed++) {
      const board = fresh(seed, { columns: 4, rows: 4, mines: 14 });
      board.open(5);
      expect(board.state).toBe('playing');
      expect(board.isOpen(5)).toBe(true);
    }
    expect(() => fresh(1, { columns: 3, rows: 3, mines: 9 })).toThrow(/1 to 8/);
  });
});

describe('a game', () => {
  it('is won exactly when every safe square is open, and then flags the other mines', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const mined = minesOf(seed, 40);
      const board = fresh(seed);
      board.open(40);
      const wanted = every(board).filter((i) => mined[i]).slice(0, 3);
      for (const i of wanted) board.flag(i);
      let last = [];
      for (const i of every(board).filter((j) => !mined[j])) {
        if (board.isOpen(i)) continue;
        expect(board.state).toBe('playing');
        last = board.open(i);
      }
      expect(board.state).toBe('won');
      expect(board.counter).toBe(0);
      const won = last.find((event) => event.type === 'won');
      expect([...won.flags, ...wanted].sort((a, b) => a - b)).toEqual(every(board).filter((i) => mined[i]));
      expect(board.open(0)).toEqual([]);
      expect(board.flag(0)).toEqual([]);
    }
  });

  it('is lost on a mine: all mines without a flag go off once, the nearest first, and wrong flags are named', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const mined = minesOf(seed, 0);
      const board = fresh(seed);
      board.open(0);
      const mines = every(board).filter((i) => mined[i]);
      const wrong = every(board).find((i) => !mined[i] && !board.isOpen(i));
      board.flag(mines[0]);
      if (wrong !== undefined) board.flag(wrong);
      const [lost] = board.open(mines[4]);
      expect(board.state).toBe('lost');
      expect(board.hit).toBe(mines[4]);
      expect(lost.mines[0]).toBe(mines[4]);
      expect([...lost.mines].sort((a, b) => a - b)).toEqual(mines.slice(1));
      expect(lost.wrong).toEqual(wrong === undefined ? [] : [wrong]);
      const far = lost.mines.map((i) => Math.hypot((i % 9) - (mines[4] % 9), Math.floor(i / 9) - Math.floor(mines[4] / 9)));
      expect(far).toEqual([...far].sort((a, b) => a - b));
    }
  });
});

describe('a flag', () => {
  it('keeps a square closed, changes the counter and can be taken away', () => {
    const mined = minesOf(3, 40);
    const board = fresh(3);
    board.open(40);
    const mine = mined.indexOf(true);
    expect(board.flag(mine)).toEqual([{ type: 'flag', at: mine }]);
    expect(board.counter).toBe(9);
    expect(board.open(mine)).toEqual([]);
    expect(board.state).toBe('playing');
    expect(board.flag(mine)).toEqual([{ type: 'unflag', at: mine }]);
    expect(board.counter).toBe(10);
    expect(board.flag(40)).toEqual([]);
  });

  it('may be set before the first click and too often, and then the counter goes below 0', () => {
    const board = fresh(3);
    for (let i = 0; i < 12; i++) board.flag(i);
    expect(board.counter).toBe(-2);
    expect(board.state).toBe('fresh');
  });

  it('inside an empty area stays, and its square stays closed', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const board = fresh(seed);
      board.flag(41);
      board.open(40);
      expect(board.isOpen(41)).toBe(false);
      expect(board.isFlagged(41)).toBe(true);
    }
  });
});

describe('a click on a number', () => {
  const ready = (seed) => {
    const mined = minesOf(seed, 40);
    const board = fresh(seed);
    board.open(40);
    const at = every(board).find((i) => {
      if (!board.numberAt(i)) return false;
      const near = board.around(i).filter((j) => !board.isOpen(j));
      return near.some((j) => mined[j]) && near.some((j) => !mined[j]);
    });
    return { mined, board, at };
  };

  it('opens the other neighbours once as many flags stand as it says, and nothing before', () => {
    let tried = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { mined, board, at } = ready(seed);
      if (at === undefined) continue;
      tried++;
      expect(board.open(at)).toEqual([]);
      const near = board.around(at);
      for (const i of near.filter((j) => mined[j])) board.flag(i);
      board.open(at);
      expect(board.state).not.toBe('lost');
      for (const i of near) expect(board.isOpen(i)).toBe(!mined[i]);
    }
    expect(tried).toBeGreaterThan(100);
  });

  it('loses when a flag is wrong', () => {
    let tried = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { mined, board, at } = ready(seed);
      if (at === undefined || board.numberAt(at) !== 1) continue;
      tried++;
      board.flag(board.around(at).find((j) => !mined[j] && !board.isOpen(j)));
      const [lost] = board.open(at);
      expect(lost.type).toBe('lost');
      expect(mined[lost.at]).toBe(true);
    }
    expect(tried).toBeGreaterThan(50);
  });
});

describe('what the board tells', () => {
  it('is never where a mine lies before the end', () => {
    const board = fresh(9);
    board.open(40);
    for (const i of every(board)) {
      expect(board.isMine(i)).toBe(null);
      if (!board.isOpen(i)) expect(board.numberAt(i)).toBe(null);
    }
  });
});

describe('the clock', () => {
  it('counts whole seconds while it runs and stops at 999', () => {
    const clock = createClock();
    clock.pass(5);
    expect(clock.shown).toBe(0);
    clock.start();
    for (let i = 0; i < 90; i++) clock.pass(1 / 60);
    expect(clock.shown).toBe(1);
    clock.stop();
    clock.pass(10);
    expect(clock.shown).toBe(1);
    clock.start();
    clock.pass(5000);
    expect(clock.shown).toBe(LONGEST);
    clock.reset();
    expect([clock.shown, clock.running]).toEqual([0, false]);
  });
});
