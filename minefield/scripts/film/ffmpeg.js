import { spawn, spawnSync } from 'node:child_process';

export const RATE = 48000;
// The PC's processor is shared with other work.
export const THREADS = ['-threads', '4'];
export const TAGS = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
// Because the encoder takes these from the pictures and not from the options, and writes none of them otherwise.
export const MARKED = 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';
export const pcm = (file) => ['-f', 's16le', '-ar', String(RATE), '-ac', '2', '-i', file];
export const AAC = ['-c:a', 'aac', '-b:a', '256k', '-ar', String(RATE)];
export const FINISHED = ['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p', ...TAGS, ...THREADS, ...AAC, '-movflags', '+faststart'];
const HOW = 'put a current ffmpeg on the PATH, or read the lines above';

export function ffmpeg(args, { tool = 'ffmpeg', binary = false } = {}) {
  const quiet = tool === 'ffmpeg' ? ['-hide_banner', '-nostats'] : ['-hide_banner'];
  const done = spawnSync(tool, [...quiet, ...args], { maxBuffer: 1 << 29, encoding: binary ? 'buffer' : 'utf8' });
  if (done.status !== 0) throw new Error(`${tool} failed (${done.error?.message ?? done.status}): ${String(done.stderr).slice(-1500)}\nFix: ${HOW}.`);
  return done;
}

export function loudnessOf(file) {
  const said = ffmpeg(['-i', file, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr;
  const summary = said.slice(said.lastIndexOf('Integrated loudness'));
  const number = (pattern) => Number(summary.match(pattern)?.[1] ?? NaN);
  return { integrated: number(/I:\s+([-\d.]+) LUFS/), peak: number(/Peak:\s+([-\d.]+) dBFS/) };
}

export function encoder(file, rate) {
  const process = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(rate), '-i', '-',
    '-vf', `scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv444p,${MARKED}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', ...TAGS, ...THREADS, file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = new Promise((done) => process.on('close', done));
  let broken = null;
  process.stdin.on('error', (error) => (broken = error));
  return {
    async write(bytes) {
      if (broken || process.exitCode !== null) throw new Error(`ffmpeg stopped taking pictures for ${file}. Fix: ${HOW}.`);
      if (!process.stdin.write(bytes)) await Promise.race([new Promise((done) => process.stdin.once('drain', done)), closed]);
    },
    async end() {
      process.stdin.end();
      const code = await closed;
      if (code) throw new Error(`ffmpeg ended with ${code} at ${file}. Fix: ${HOW}.`);
    },
  };
}
