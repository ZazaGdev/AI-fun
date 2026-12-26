import { existsSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { HIT_AT } from '../../src/blast/script.js';
import { report } from '../checks/shared.mjs';
import { RATE, ffmpeg, loudnessOf } from './ffmpeg.js';
import { FADE, GAMES, MOST_SECONDS, PICTURES } from './games.js';

const LOUDEST = [-2.5, -1.4];
const QUIETEST = -45;
const LATE_MOST = 0.04;
// A wrong colour matrix gives about 1.7 on blocks and a wrong range 7, the right ones 0.7.
const COLOUR_MOST = 1.2;
const BLOCKS = [120, 68];
// The mean change of brightness under which two pictures are the same one again; the film grain alone gives more than 1.
const EQUAL = 0.3;
// Grey levels of a small copy of the picture: far more than grass in the wind or a sod in flight changes in one picture.
const FLASH = 40;
const SMALL = [96, 54];
const AGAIN = 'run npm run film -- <folder> again and read what it says';

const folder = process.argv.slice(2).find((word) => !word.startsWith('--'));
if (!folder) throw new Error('Say where the films are: npm run film:check -- <folder>.');
const out = resolve(folder);
const listFile = join(out, 'film.json');
if (!existsSync(listFile)) throw new Error(`${listFile} is not there: ${AGAIN}.`);
const { preview, trial, rate, films } = JSON.parse(await readFile(listFile, 'utf8'));
const found = report('film');

const probe = (file) => JSON.parse(ffmpeg(['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { tool: 'ffprobe' }).stdout);
const raw = (args) => ffmpeg(['-v', 'error', ...args, '-f', 'rawvideo', '-'], { binary: true }).stdout;

// Whether the index of the file stands before the pictures, so that it plays while it still comes in.
async function fast(file) {
  const handle = await open(file);
  const head = Buffer.alloc(16);
  try {
    for (let at = 0; (await handle.read(head, 0, 16, at)).bytesRead >= 8;) {
      const name = head.toString('latin1', 4, 8);
      if (name === 'moov' || name === 'mdat') return name === 'moov';
      const size = head.readUInt32BE(0);
      at += size === 1 ? Number(head.readBigUInt64BE(8)) : Math.max(8, size);
    }
  } finally {
    await handle.close();
  }
  return false;
}

async function form(name, file, film) {
  const { streams, format } = probe(file);
  const video = streams.find((one) => one.codec_type === 'video');
  const sound = streams.find((one) => one.codec_type === 'audio');
  const size = preview ? '960x540' : '1920x1080';
  const wanted = name === 'both' ? Object.values(GAMES).reduce((sum, game) => sum + Math.min(game.seconds, trial ?? Infinity), 0) : Math.min(GAMES[name].seconds, trial ?? Infinity);
  const long = Number(format.duration);
  found.expect(`${name}: ${wanted} s long and under ${MOST_SECONDS} s`, Math.abs(long - wanted) < 0.1 && long <= MOST_SECONDS + 0.1, `${long.toFixed(2)} s`, AGAIN);
  const got = `${video.width}x${video.height}, ${video.r_frame_rate}, ${video.nb_frames} pictures`;
  found.expect(`${name}: ${size} at ${rate} pictures a second`, `${video.width}x${video.height}` === size && video.r_frame_rate === `${rate}/1` && Number(video.nb_frames) === Math.round(wanted * rate), got, AGAIN);
  const kind = [video.codec_name, video.profile, video.pix_fmt, video.color_range, video.color_space, video.color_primaries, video.color_transfer].join(' ');
  found.expect(`${name}: H.264 high, yuv420p, tagged bt709, index first`, kind === 'h264 High yuv420p tv bt709 bt709 bt709' && (await fast(file)), kind, 'see the arguments of the finished film in scripts/film/film.mjs');
  const audio = sound ? `${sound.codec_name} ${sound.sample_rate} Hz, ${Math.round(sound.bit_rate / 1000)} kbit/s` : 'none';
  found.expect(`${name}: AAC at 48 kHz`, sound?.codec_name === 'aac' && sound.sample_rate === String(RATE), audio, 'see AAC in scripts/film/ffmpeg.js');
}

function volume(name, file) {
  const { integrated, peak } = loudnessOf(file);
  found.expect(`${name}: there is sound, with its peak at most ${LOUDEST[1]} dBTP`, integrated > QUIETEST && peak <= LOUDEST[1], `${integrated} LUFS, peak ${peak} dBTP`, 'see sounds() and gainOf() in scripts/film/film.mjs');
  return peak;
}

function moving(name, file, film) {
  // Not freezedetect, which calls every pair frozen when the time asked is under one picture.
  const said = ffmpeg(['-v', 'error', '-i', file, '-map', '0:v', '-vf', 'tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-']).stdout;
  const pairs = [...said.matchAll(/pts_time:([\d.]+)\s+lavfi\.signalstats\.YAVG=([\d.]+)/g)]
    .map(([, at, change]) => ({ at: Number(at), change: Number(change) }))
    .filter(({ at }) => film.join === undefined || Math.abs(at - film.join) > FADE + 0.05);
  const stopped = pairs.filter(({ change }) => change < EQUAL);
  const least = Math.min(...pairs.map(({ change }) => change));
  const got = stopped.length ? `${stopped.length} times, first at ${stopped.slice(0, 5).map(({ at }) => at.toFixed(2)).join(', ')} s` : `the least change is ${least.toFixed(2)} of 255`;
  found.expect(`${name}: no picture equal to the one before it`, pairs.length > 0 && !stopped.length, got, 'the grass always moves: see that the director takes a new picture each time, scripts/film/director.js');
}

function blast(name, file, film) {
  const title = `${name}: the first blast is heard within ${LATE_MOST * 1000} ms of its picture`;
  const click = GAMES.lost.moves.at(-1)[0];
  if (preview) return found.notRun(title, 'a preview holds one picture in six: take the film without --preview');
  if (film.seconds < click + HIT_AT + 0.5) return found.notRun(title, 'the film is cut before the blast');
  const from = Math.round((click + 0.2) * PICTURES) / PICTURES;
  const [wide, high] = SMALL;
  const pictures = raw(['-ss', String(from - 0.001), '-i', file, '-t', '0.9', '-vf', `scale=${wide}:${high}:flags=area,format=gray`]);
  const count = pictures.length / (wide * high);
  let flash = null;
  for (let k = 1; k < count && flash === null; k++) {
    for (let i = 0; i < wide * high; i++) {
      if (pictures[k * wide * high + i] - pictures[(k - 1) * wide * high + i] > FLASH) {
        flash = from + k / PICTURES;
        break;
      }
    }
  }
  const bytes = raw(['-i', file, '-map', '0:a', '-ac', '1', '-ar', String(RATE), '-c:a', 'pcm_f32le', '-f', 'f32le']);
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const around = flash ?? click + HIT_AT;
  const step = RATE / 1000;
  const peaks = Array.from({ length: 800 }, (_, k) => {
    let top = 0;
    const at = Math.round((around - 0.25) * RATE) + k * step;
    for (let i = at; i < at + step; i++) top = Math.max(top, Math.abs(samples[i] ?? 0));
    return top;
  });
  const most = Math.max(...peaks);
  // Loud and staying loud, because a plate or a clod that knocks just before the blast is as loud for a few thousandths.
  const first = peaks.findIndex((top, k) => top > most / 4 && peaks.slice(k, k + 40).reduce((sum, one) => sum + one, 0) / 40 > most / 4);
  const onset = first < 0 ? null : around - 0.25 + first / 1000;
  const good = flash !== null && onset !== null && Math.abs(onset - flash) <= LATE_MOST;
  return found.expect(title, good, `flash at ${flash?.toFixed(3) ?? 'none found'} s, sound at ${onset?.toFixed(3)} s`, 'see the order of clicks and steps in scripts/film/director.js and src/sound/render.js');
}

// On blocks and not on single points, because yuv420p keeps one colour for four points and the grain is new in each
// encoding: point by point that alone is 3 of 255, while a wrong matrix or range still shows in the blocks.
function colour(name, file, film) {
  const title = `${name}: the colours are the canvas's own, blocks of 16 points under ${COLOUR_MOST} of 255 apart on the mean`;
  if (!film.reference) return found.notRun(title, 'no picture of the canvas was kept: take the film without --preview and longer than 5 s');
  const { picture, png, cursor } = film.reference;
  const [wide, high] = BLOCKS;
  const blocks = `format=rgb24,scale=${wide}:${high}:flags=area`;
  const made = raw(['-i', file, '-vf', `select=eq(n\\,${picture}),scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,${blocks}`, '-frames:v', '1', '-pix_fmt', 'rgb24']);
  const truth = raw(['-i', join(out, png), '-vf', blocks, '-pix_fmt', 'rgb24']);
  if (made.length !== truth.length) return found.expect(title, false, `${made.length} and ${truth.length} bytes`, AGAIN);
  let sum = 0;
  let counted = 0;
  for (let at = 0; at < made.length; at++) {
    const block = Math.floor(at / 3);
    const [x, y] = [(block % wide) * (1920 / wide), Math.floor(block / wide) * (1080 / high)];
    // The cursor is in the film and not in the canvas.
    if (x > cursor[0] - 24 && x < cursor[0] + 28 && y > cursor[1] - 24 && y < cursor[1] + 38) continue;
    sum += Math.abs(made[at] - truth[at]);
    counted++;
  }
  return found.expect(title, sum / counted < COLOUR_MOST, `${(sum / counted).toFixed(2)} of 255`, 'see the colour filters in scripts/film/ffmpeg.js and the screenshot in film.mjs');
}

function sheet(name, file, film) {
  const made = join(out, `${name}.sheet.jpg`);
  ffmpeg(['-y', '-v', 'error', '-i', file, '-vf', `select=not(mod(n\\,${rate})),scale=320:-2,tile=6x${Math.ceil(film.seconds / 6)}:padding=4`, '-frames:v', '1', '-q:v', '3', made]);
  found.note(`${name}: one picture a second, six across: ${made}`);
}

const peaks = [];
for (const name of ['lost', 'won', 'both']) {
  const film = films[name];
  const file = join(out, `${name}.mp4`);
  if (!film || !existsSync(file)) {
    found.notRun(`${name}: the film`, `it was not taken: npm run film -- <folder>${name === 'both' ? '' : ` --only=${name}`}`);
    continue;
  }
  await form(name, file, film);
  peaks.push(volume(name, file));
  moving(name, file, film);
  if (name === 'lost') blast(name, file, film);
  if (name !== 'both') colour(name, file, film);
  sheet(name, file, film);
}
const loudest = Math.max(...peaks);
found.expect(`the loudest peak of the films lies at -1.5 dBTP`, loudest >= LOUDEST[0] && loudest <= LOUDEST[1], `${loudest} dBTP`, 'see gainOf() in scripts/film/film.mjs');

console.log(found.lines.join('\n'));
console.log(found.counts.failed ? `${found.counts.failed} checks failed, ${found.counts.notRun} not run` : `no check failed, ${found.counts.notRun} not run`);
process.exit(found.counts.failed ? 1 : 0);
