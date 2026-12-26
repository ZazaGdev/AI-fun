import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { buildAndServe, openBrowser, SIZE } from './chrome.mjs';
import { entrances } from './checks/entrances.mjs';
import { fight } from './checks/fight.mjs';
import { frame } from './checks/frame.mjs';
import { marks } from './checks/marks.mjs';
import { onward } from './checks/onward.mjs';
import { page } from './checks/page.mjs';
import { report } from './checks/shared.mjs';
import { room } from './checks/room.mjs';
import { sound } from './checks/sound.mjs';
import { speed } from './checks/speed.mjs';
import { throwing } from './checks/throwing.mjs';
import { READING_ROOM } from '../src/sim/levels/reading-room.js';
import { shortestWin } from './fights.mjs';
import { DIST } from './serve-frame.mjs';

const MOST_BYTES = 2 * 1024 * 1024;
const RULES = { page, frame, fight, throwing, marks, entrances, sound, room, onward };
// The card and the processor are shared with other work on this PC.
const AT_ONCE = 3;
const PARTS = [...Object.keys(RULES), 'speed'];
const SMALL = { width: 1280, height: 720 };

const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));
const wrong = asked.find((word) => !PARTS.includes(word));
if (wrong) throw new Error(`There is no part "${wrong}". Name one or more of ${PARTS.join(', ')}, or none for all: npm run check -- page.`);
const wanted = (part) => !asked.length || asked.includes(part);

const totals = { failed: 0, notRun: 0 };

function tell(out, from, name) {
  console.log([...out.lines, ...(name ? [`     ${name}: ${((Date.now() - from) / 1000).toFixed(0)} s`] : [])].join('\n'));
  totals.failed += out.counts.failed;
  totals.notRun += out.counts.notRun;
}

async function run(name, work, size) {
  const out = report(name);
  const from = Date.now();
  let browser;
  try {
    browser = await openBrowser(size);
    await work(browser, out);
    out.expect('nothing in the console', !browser.problems.length, [...new Set(browser.problems)].slice(0, 4).join(' | '), 'mend the first message');
    out.expect('no request to another address', !browser.strangers.length, browser.strangers.slice(0, 3).join(', '), 'all the page needs is made by code or imported, so that it is in the one file');
  } catch (error) {
    out.expect('the part runs to its end', false, error.message.split('\n')[0], `run npm run check -- ${name} alone and read the error`);
  } finally {
    await browser?.close();
  }
  tell(out, from, name);
}

async function oneFile() {
  const out = report('build');
  const files = await readdir(DIST, { recursive: true });
  const built = join(DIST, 'index.html');
  const bytes = (await stat(built)).size;
  out.expect('the build is one file under 2 MB', files.length === 1 && bytes < MOST_BYTES, `${files.join(', ')}, ${(bytes / 1024).toFixed(0)} KB`, 'the one-page plugin in vite.config.js puts everything into index.html; make what is large by code');
  const flat = async (path) => (await readFile(path, 'utf8')).replace(/\r/g, '').trim();
  const licence = await flat(new URL('../node_modules/three/LICENSE', import.meta.url));
  out.expect('the licence of three is in the built page', (await flat(built)).includes(licence), '', 'the one-page plugin in vite.config.js writes it in behind the charset');
  tell(out);
}

const from = Date.now();
const stop = await buildAndServe();
try {
  await oneFile();
  // Before any browser runs, because the seconds it takes would stall the parts that share this process.
  if (['fight', 'sound', 'onward', 'speed'].some(wanted)) shortestWin();
  if (['sound', 'room', 'onward', 'speed'].some(wanted)) shortestWin(24, READING_ROOM);
  const waiting = Object.entries(RULES).filter(([name]) => wanted(name));
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) await run(...next, SMALL);
  }));
  // Alone and last, because the other parts' browsers would be counted as the game's own time.
  if (wanted('speed')) await run('speed', speed, SIZE);
} finally {
  stop();
}

const seconds = ((Date.now() - from) / 1000).toFixed(0);
console.log(totals.failed ? `${totals.failed} checks failed, ${totals.notRun} not run, ${seconds} s` : `no check failed, ${totals.notRun} not run, ${seconds} s`);
process.exit(totals.failed ? 1 : 0);
