import { openPage, serve } from './chrome.mjs';
import { air } from './checks/air.mjs';
import { counters } from './checks/counters.mjs';
import { flags } from './checks/flags.mjs';
import { games } from './checks/games.mjs';
import { lostGame } from './checks/lost.mjs';
import { numbers } from './checks/numbers.mjs';
import { pageRules } from './checks/page.mjs';
import { report } from './checks/shared.mjs';
import { sound } from './checks/sound.mjs';
import { speed } from './checks/speed.mjs';
import { squares } from './checks/squares.mjs';

const RULES = { squares, games, page: pageRules, numbers, flags, counters, air, sound, lost: lostGame };
// The card and the processor are shared with other work on this PC.
const AT_ONCE = 3;
const PARTS = [...Object.keys(RULES), 'speed'];
const SMALL = { width: 1280, height: 720 };
const FULL = { width: 1920, height: 1080 };

const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));
const wrong = asked.find((word) => !PARTS.includes(word));
if (wrong) throw new Error(`There is no part "${wrong}". Name one or more of ${PARTS.join(', ')}, or none for all: npm run check -- squares.`);
const wanted = (part) => !asked.length || asked.includes(part);

const totals = { failed: 0, notRun: 0 };

async function run(origin, name, work, size) {
  const out = report(name);
  const from = Date.now();
  let open;
  try {
    open = await openPage(origin, { size });
    await work(open.page, out);
    out.expect('nothing in the console', !open.problems.length, [...new Set(open.problems)].slice(0, 4).join(' | '), 'fix the first message');
    out.expect('no request to another address', !open.strangers.length, open.strangers.slice(0, 3).join(', '), 'every picture is taken in with import, see src/assets');
  } catch (error) {
    out.expect('the part runs to its end', false, error.message.split('\n')[0], `run npm run check -- ${name} --built alone and read the error`);
  } finally {
    await open?.close();
  }
  console.log([...out.lines, `     ${name}: ${((Date.now() - from) / 1000).toFixed(0)} s`].join('\n'));
  totals.failed += out.counts.failed;
  totals.notRun += out.counts.notRun;
}

const server = await serve();
try {
  const waiting = Object.entries(RULES).filter(([name]) => wanted(name));
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) await run(server.origin, ...next, SMALL);
  }));
  // Alone and last, because the other parts' browsers would be counted as the game's own time.
  if (wanted('speed')) await run(server.origin, 'speed', speed, FULL);
} finally {
  await server.close();
}

console.log(totals.failed ? `${totals.failed} checks failed, ${totals.notRun} not run` : `no check failed, ${totals.notRun} not run`);
process.exit(totals.failed ? 1 : 0);
