// node scripts/film/film.mjs <folder outside the tracked files> [--every=30]
// One day of the bear as a film with its own sound: taken from the page picture by picture, with planned clicks and a
// drawn pointer. With --every only each so many-th picture is kept, as a sheet to look at before the long run.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withPage } from '../chrome.mjs';
import { soundOf } from '../sound/render.mjs';
import { director } from './director.js';

const RATE = 60;
const STEPS = 120 / RATE;
// Seconds of the day that are shown. The middle of the walk and two of the ten fish are left out, or the film would
// pass a minute.
const PARTS = [[1, 13], [22.6, 38.6], [45.2, 75.2]];
const FADE = 0.5;
const PEAK = -1.5;

const words = process.argv.slice(2);
const folder = words.find((w) => !w.startsWith('--'));
const every = Number(words.find((w) => w.startsWith('--every='))?.slice(8) ?? 1);
if (!folder || !(every >= 1)) {
  console.error('Say where the film goes: node scripts/film/film.mjs <folder> [--every=30]');
  process.exit(2);
}
const out = resolve(folder);
mkdirSync(out, { recursive: true });
const file = (name) => join(out, name);

function ffmpeg(args) {
  const made = spawnSync('ffmpeg', ['-y', '-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1e8 });
  if (made.error || made.status) throw new Error(`ffmpeg failed: put a current ffmpeg on the PATH or mend this: ${made.error?.message ?? made.stderr.slice(-800)}`);
  return made.stderr;
}

function encoder(name) {
  const child = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(RATE), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-threads', '4', name], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise((done, fail) => child.on('close', (code) => (code ? fail(new Error(`ffmpeg ended with ${code} at ${name}`)) : done())));
  return {
    async add(bytes) {
      if (!child.stdin.write(bytes)) await new Promise((go) => child.stdin.once('drain', go));
    },
    async end() {
      child.stdin.end();
      await ended;
    },
  };
}

const partOf = (time) => PARTS.findIndex(([from, to]) => time >= from && time < to);
const began = Date.now();
const since = () => `${((Date.now() - began) / 1000).toFixed(0)} s`;
let played;
const problems = await withPage(async (page) => {
  const screen = await page.context().newCDPSession(page);
  await page.evaluate(director);
  const encoders = every === 1 ? PARTS.map((_, i) => encoder(file(`part-${i + 1}.mkv`))) : [];
  let kept = 0;
  for (let k = 0; ; k++) {
    const time = (k * STEPS) / 120;
    const { done, phase } = await page.evaluate(([n, steps]) => window.__film.picture(n, steps), [k, STEPS]);
    if (done) break;
    const part = partOf(time);
    if (part < 0 || k % every) continue;
    const { data } = await screen.send('Page.captureScreenshot', { format: 'jpeg', quality: every === 1 ? 100 : 80, optimizeForSpeed: true });
    const bytes = Buffer.from(data, 'base64');
    if (every === 1) await encoders[part].add(bytes);
    else writeFileSync(file(`${time.toFixed(2).padStart(5, '0')}-${phase}.jpg`), bytes);
    if (++kept % 600 === 0) console.log(`${kept} pictures, ${phase}, ${since()}`);
  }
  await Promise.all(encoders.map((one) => one.end()));
  played = await page.evaluate(() => window.__film.played());
  console.log(`${kept} pictures of ${played.steps / 120} s, ${played.caught} fish with ${played.presses.length - 1} clicks, ${since()}`);
}, { size: { width: 1920, height: 1080 }, ready: () => window.__bear?.ready });
if (problems.length) throw new Error(`The page's console was not clean: ${problems.slice(0, 3).join('\n')}`);
if (played.caught !== 10) throw new Error(`${played.caught} fish and not 10: see the clicks in scripts/film/director.js`);

const sound = await soundOf(played);
writeFileSync(file('day.wav'), sound.wav);
if (every === 1) {
  const joined = [];
  let long = 0;
  PARTS.forEach(([from, to], i) => {
    joined.push(`[${PARTS.length}:a]atrim=${from}:${to},asetpts=PTS-STARTPTS[a${i}]`);
    if (i) {
      const [seen, heard] = i === 1 ? ['0:v', 'a0'] : [`v${i - 1}`, `h${i - 1}`];
      joined.push(`[${seen}][${i}:v]xfade=transition=fade:duration=${FADE}:offset=${(long - FADE).toFixed(3)}[v${i}]`, `[${heard}][a${i}]acrossfade=d=${FADE}[h${i}]`);
      long -= FADE;
    }
    long += to - from;
  });
  const end = PARTS.length - 1;
  const measured = ffmpeg(['-i', file('day.wav'), '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const peak = Number(measured.match(/Peak:\s+(-?[\d.]+) dBFS/)[1]);
  ffmpeg([
    ...PARTS.flatMap((_, i) => ['-i', file(`part-${i + 1}.mkv`)]), '-i', file('day.wav'), '-filter_complex',
    [
      ...joined,
      `[v${end}]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`,
      `[h${end}]volume=${(PEAK - peak).toFixed(2)}dB,afade=t=out:st=${(long - 0.6).toFixed(2)}:d=0.6[a]`,
    ].join(';'),
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-maxrate', '45M', '-bufsize', '90M', '-threads', '4',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', '-shortest', file('bear-day.mp4'),
  ]);
}
console.log(`done after ${since()}: ${out}`);
