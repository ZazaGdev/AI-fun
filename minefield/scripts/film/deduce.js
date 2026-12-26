// Only the two rules a player uses by eye, because each click in the films must be one that somebody watching can follow.
export function deduce(board) {
  const mines = new Set();
  const safe = new Set();
  const squares = Array.from({ length: board.columns * board.rows }, (_, i) => i);
  const unknown = (i) => !board.isOpen(i) && !mines.has(i) && !safe.has(i);
  const settle = (list, count) => {
    if (count === 0) for (const i of list) safe.add(i);
    else if (count === list.length) for (const i of list) mines.add(i);
  };
  for (let known = -1; known !== mines.size + safe.size;) {
    known = mines.size + safe.size;
    const rules = squares.filter((i) => board.isOpen(i)).map((i) => ({
      closed: board.around(i).filter(unknown),
      left: board.numberAt(i) - board.around(i).filter((j) => mines.has(j)).length,
    })).filter((rule) => rule.closed.length);
    for (const rule of rules) settle(rule.closed, rule.left);
    for (const small of rules) {
      for (const large of rules) {
        if (small.closed.length >= large.closed.length || !small.closed.every((i) => large.closed.includes(i))) continue;
        settle(large.closed.filter((i) => !small.closed.includes(i)), large.left - small.left);
      }
    }
  }
  return { mines, safe };
}
