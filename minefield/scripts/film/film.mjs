import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { cardLoad, openPage, serve } from '../chrome.mjs';
import { direct } from './director.js';
import { AAC, FINISHED, MARKED, encoder, ffmpeg, loudnessOf, pcm } from './ffmpeg.js';
import { FADE, GAMES, PICTURES, STEP } from './games.js';

const SIZE = { width: 1920, height: 1080 };
// The game's clock when a film starts, the same in every run, because the wind in the grass and in the sound goes by it.
const FROM = 20;
// The smoothing over time needs 64 pictures to come to rest.
const SETTLE = 2;
// Because the smoothing of edges goes round with the pictures drawn since the load, which differ from load to load.
const ROUND = 96;
const EVERY = 6;
const PEAK = -1.5;
const REFERENCE = 5 * PICTURES;
const USE = 'npm run film -- <folder> [--only=lost|won] [--preview] [--seconds=<cut each film here, for a trial>]';

const args = process.argv.slice(2);
const folder = args.find((word) => !word.startsWith('--'));
const option = (name) => args.find((word) => word.startsWith(`--${name}=`))?.slice(name.length + 3);
const preview = args.includes('--preview');
const only = option('only');
const trial = option('seconds') === undefined ? null : Number(option('seconds'));
if (!folder || (only && !GAMES[only]) || (trial !== null && !(trial >= 1))) throw new Error(`Say where the films go: ${USE}.`);
const out = resolve(folder);
await mkdir(out, { recursive: true });

const every = preview ? EVERY : 1;
const rate = PICTURES / every;
const secondsOf = (name) => Math.min(GAMES[name].seconds, trial ?? Infinity);
const file = (name) => join(out, name);

const listFile = file('film.json');
const before = existsSync(listFile) ? JSON.parse(await readFile(listFile, 'utf8')) : null;
// A film of an earlier run is kept for the joined one only when it was taken the same way.
const films = before && before.preview === preview && before.trial === trial ? before.films : {};
delete films.both;

async function ready(page) {
  await page.waitForFunction(() => window.__minefield?.ready && window.__minefield.sound().ready);
}

async function sounds(page) {
  for (const [name, game] of Object.entries(GAMES)) {
    const made = await page.evaluate((options) => window.__minefield.renderSound(options, true), { script: game.moves, seconds: secondsOf(name), seed: game.seed, from: FROM });
    await writeFile(file(`${name}.pcm`), Buffer.from(made.data, 'base64'));
  }
}

// One gain for both games, set on the sound as AAC gives it back, because the encoding moves the peaks a little.
function gainOf() {
  const names = Object.keys(GAMES);
  const trials = [...names.map((name) => [name]), names];
  let gain = 0;
  for (let round = 0; round < 3; round++) {
    const peaks = trials.map((list, i) => {
      const made = file(`peak${i}.m4a`);
      ffmpeg(['-y', ...list.flatMap((name) => pcm(file(`${name}.pcm`))), '-filter_complex', `${joinedSound(list, 0)}[s]volume=${gain.toFixed(3)}dB[a]`, '-map', '[a]', ...AAC, made]);
      return loudnessOf(made).peak;
    });
    const over = Math.max(...peaks) - PEAK;
    if (!Number.isFinite(over)) throw new Error('No peak could be read from the sound: see loudnessOf() in scripts/film/ffmpeg.js.');
    if (Math.abs(over) < 0.05) break;
    gain -= over;
  }
  return gain;
}

function joinedSound(names, first) {
  if (names.length === 1) return `[${first}:a]anull[s];`;
  const [a, b] = names.map(secondsOf);
  return `[${first}:a]afade=t=out:st=${a - FADE}:d=${FADE}[x];[${first + 1}:a]afade=t=in:st=0:d=${FADE},atrim=end=${b}[y];[x][y]concat=n=2:v=0:a=1[s];`;
}

async function take(page, name) {
  const game = GAMES[name];
  await page.reload();
  await ready(page);
  const stats = await page.evaluate(async ({ seed, from, settle, round, rate }) => {
    const t = window.__minefield;
    t.hand(true);
    t.seed(seed);
    t.view({ zoom: 0 });
    const left = from - settle - t.state().now;
    if (left < 0) throw new Error(`The page took ${t.state().now.toFixed(1)} s of the game's clock to get ready: raise FROM in scripts/film/film.mjs.`);
    await t.run(left, 0.5);
    await t.still((round - ((t.stats().pictures + settle * rate) % round)) % round);
    await t.run(settle);
    return t.stats();
  }, { seed: game.seed, from: FROM, settle: SETTLE, round: ROUND, rate: PICTURES });
  if (stats.pictures % ROUND) throw new Error(`${stats.pictures} pictures were drawn before the film and not a whole number of ${ROUND}: see take() in scripts/film/film.mjs.`);
  if (stats.scale !== 1 || stats.size[0] !== SIZE.width) throw new Error(`The page draws ${stats.size.join(' x ')} at scale ${stats.scale} and not ${SIZE.width} x ${SIZE.height} at 1: close other programs that use the card and run again.`);
  await page.evaluate(direct, { moves: game.moves, zooms: game.zooms, rest: game.rest, leave: game.leave, step: STEP });

  const screen = await page.context().newCDPSession(page);
  // Not png, which takes twice as long for a picture full of grain; at 100 it is under 1 of 255 from the canvas.
  const shot = { format: 'jpeg', quality: 100, optimizeForSpeed: true, ...(preview && { clip: { x: 0, y: 0, ...SIZE, scale: 0.5 } }) };
  const video = encoder(file(`${name}.take.mkv`), rate);
  const pictures = Math.round(secondsOf(name) * PICTURES);
  const reference = preview || pictures <= REFERENCE ? null : { picture: REFERENCE, png: `${name}.reference.png` };
  let last = null;
  let same = 0;
  const from = Date.now();
  const spent = { drawn: 0, taken: 0, encoded: 0 };
  const timed = async (part, work) => {
    const start = performance.now();
    const made = await work;
    spent[part] += performance.now() - start;
    return made;
  };
  for (let k = 0; k < pictures; k++) {
    const { cursor, kept } = await timed('drawn', page.evaluate((keep) => window.__film.picture(keep), k === reference?.picture));
    if (kept) {
      await writeFile(file(reference.png), Buffer.from(kept.split(',')[1], 'base64'));
      reference.cursor = cursor;
    }
    if (k % every) continue;
    const bytes = Buffer.from((await timed('taken', screen.send('Page.captureScreenshot', shot))).data, 'base64');
    if (last?.equals(bytes)) same++;
    last = bytes;
    await timed('encoded', video.write(bytes));
    if (k % (10 * PICTURES) === 0) console.log(`${name}: picture ${k} of ${pictures} after ${((Date.now() - from) / 1000).toFixed(0)} s`);
  }
  await timed('encoded', video.end());
  const seconds = (Date.now() - from) / 1000;
  const parts = Object.entries(spent).map(([part, ms]) => `${part} ${(ms / 1000).toFixed(0)} s`).join(', ');
  console.log(`${name}: ${pictures} pictures in ${seconds.toFixed(0)} s, ${((1000 * seconds) / pictures).toFixed(0)} ms a picture (${parts}), ${same} the same as the one before (card: ${cardLoad()})`);
  films[name] = { seconds: pictures / PICTURES, clicks: game.moves.map(([at]) => at), ...(reference && { reference }) };
}

function encode(name, gain) {
  ffmpeg(['-y', '-i', file(`${name}.take.mkv`), ...pcm(file(`${name}.pcm`)), '-vf', `format=yuv420p,${MARKED}`, '-af', `volume=${gain.toFixed(3)}dB`, '-map', '0:v', '-map', '1:a', ...FINISHED, file(`${name}.mp4`)]);
}

function join2(gain) {
  const names = Object.keys(GAMES);
  const length = films[names[0]].seconds;
  const video = `[0:v]fade=t=out:st=${length - FADE}:d=${FADE}[v0];[1:v]fade=t=in:st=0:d=${FADE}[v1];[v0][v1]concat=n=2:v=1:a=0,format=yuv420p,${MARKED}[v];`;
  ffmpeg(['-y', ...names.flatMap((name) => ['-i', file(`${name}.take.mkv`)]), ...names.flatMap((name) => pcm(file(`${name}.pcm`))), '-filter_complex', `${video}${joinedSound(names, 2)}[s]volume=${gain.toFixed(3)}dB[a]`, '-map', '[v]', '-map', '[a]', ...FINISHED, file('both.mp4')]);
  films.both = { seconds: films[names[0]].seconds + films[names[1]].seconds, join: length };
}

const began = Date.now();
const say = (words) => console.log(`${((Date.now() - began) / 1000).toFixed(0).padStart(4)} s  ${words}`);
const server = await serve();
let open;
try {
  open = await openPage(server.origin, { size: SIZE, flags: ['--force-color-profile=srgb'] });
  say(`card: ${open.card}, load at the start: ${cardLoad()}`);
  await ready(open.page);
  await sounds(open.page);
  const gain = gainOf();
  say(`one gain for both games: ${gain.toFixed(2)} dB`);
  for (const name of only ? [only] : Object.keys(GAMES)) {
    await take(open.page, name);
    say(`${name}: pictures taken`);
    encode(name, gain);
    say(file(`${name}.mp4`));
  }
  if (Object.keys(GAMES).every((name) => films[name] && existsSync(file(`${name}.take.mkv`)))) {
    // Encoded anew, because the other film of an earlier run has the gain of that run.
    for (const name of Object.keys(GAMES)) if (only && name !== only) encode(name, gain);
    join2(gain);
    say(file('both.mp4'));
  }
  if (open.problems.length) throw new Error(`The page's console said: ${[...new Set(open.problems)].slice(0, 6).join('\n')}. Fix the first message.`);
  await writeFile(listFile, JSON.stringify({ preview, trial, rate, films }, null, 2));
  for (let i = 0; i <= Object.keys(GAMES).length; i++) await rm(file(`peak${i}.m4a`), { force: true });
  say('done; now: npm run film:check -- <that folder>');
} finally {
  await open?.close();
  await server.close();
}
