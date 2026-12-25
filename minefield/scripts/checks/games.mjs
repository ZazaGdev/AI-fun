import { EVERY, FIRST, SEED, click, landed, newBoard, same, state, truthOf } from './shared.mjs';

const RULES = 'the rules are tested by npm test, so look at the mouse handlers in src/main.js and at src/play/stage.js';

async function clockStands(page) {
  const { seconds } = await state(page);
  await page.waitForTimeout(1300);
  return (await state(page)).seconds === seconds;
}

// A number that still has a closed neighbour without a mine, so that the click on it has something to open.
function chordOn(board, mines) {
  for (const square of EVERY) {
    if (!board.isOpen(square) || !board.numberAt(square)) continue;
    const near = board.around(square);
    const opens = near.filter((i) => !board.isOpen(i) && !mines.includes(i));
    if (opens.length) return { square, marks: near.filter((i) => mines.includes(i)), opens };
  }
  return null;
}

async function won(page, out) {
  await newBoard(page);
  await click(page, FIRST);
  let now = await state(page);
  const { mines, board } = truthOf(SEED);
  out.expect('the first left click opens an empty area and starts the game', now.phase === 'playing' && now.open.length > 1 && same(now.open, EVERY.filter((i) => board.isOpen(i))), `${now.open.length} squares, ${now.phase}`, RULES);

  const chord = chordOn(board, mines);
  if (!chord) out.notRun('the click on a number', `seed ${SEED} leaves no number to click: choose another SEED in scripts/checks/shared.mjs`);
  else {
    await click(page, chord.square);
    const early = (await state(page)).open.length;
    for (const square of chord.marks) await click(page, square, 'right');
    await click(page, chord.square);
    now = await state(page);
    out.expect('a click on a number without its flags does nothing, with them it opens the other neighbours', early === EVERY.filter((i) => board.isOpen(i)).length && chord.opens.every((i) => now.open.includes(i)), `square ${chord.square}, ${chord.opens.length} neighbours`, RULES);
  }

  const safe = () => EVERY.filter((i) => !now.open.includes(i) && !mines.includes(i));
  if (safe().length) {
    const held = safe()[0];
    await click(page, held, 'right');
    await click(page, held);
    now = await state(page);
    out.expect('a flagged square does not open', !now.open.includes(held) && now.flagged.includes(held), `square ${held}`, RULES);
    await click(page, held, 'right');
    now = await state(page);
  }

  let clicks = 0;
  while (now.phase === 'playing' && safe().length && clicks < 81) {
    await click(page, safe()[0]);
    clicks++;
    now = await state(page);
  }
  out.expect('one game is won with left and right clicks alone', now.phase === 'won' && same(now.flagged, mines) && now.counter === 0 && now.open.length === 81 - mines.length, `${now.phase}, ${now.open.length} open, ${now.flagged.length} flags, counter ${now.counter}`, RULES);
  out.expect('the clock stops when the game is won', await clockStands(page), '', 'see createClock() in src/rules/board.js and play() in src/play/stage.js');
  await click(page, mines[0], 'right');
  out.expect('after the game a right click changes nothing', same((await state(page)).flagged, mines), '', RULES);
  await landed(page);
}

async function lost(page, out) {
  await newBoard(page);
  await click(page, FIRST);
  await page.waitForTimeout(1200);
  const { mines } = truthOf(SEED);
  let now = await state(page);
  out.expect('the clock counts whole seconds from the first click', now.seconds >= 1, `${now.seconds} s after 1.2 s`, 'see pass() in src/play/stage.js');
  const wrongFlag = EVERY.find((i) => !now.open.includes(i) && !mines.includes(i));
  await click(page, wrongFlag, 'right');
  await click(page, mines[0], 'right');
  await click(page, mines[0]);
  now = await state(page);
  out.expect('a flagged mine does not go off', now.phase === 'playing', now.phase, RULES);
  await click(page, mines[1]);
  now = await state(page);
  out.expect('one game is lost with left and right clicks alone', now.phase === 'lost', now.phase, RULES);
  out.expect('the clock stops when the game is lost', await clockStands(page), '', 'see play() in src/play/stage.js');
  const open = now.open.length;
  await click(page, wrongFlag, 'right');
  await click(page, EVERY.find((i) => !now.open.includes(i) && i !== wrongFlag && !mines.includes(i)));
  now = await state(page);
  out.expect('after the game no click changes anything', now.open.length === open && same(now.flagged, [wrongFlag, mines[0]]), `${now.open.length} open`, RULES);
}

export async function games(page, out) {
  await won(page, out);
  await lost(page, out);
}
