// node scripts/sound/render.mjs <out.wav>
// The sound of one made-up day and the waking of the next, as the page would play it, with its loudness by phase and
// the time of every single sound. No graphics card is used. The film asks for the sound of the day it has played.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

function wavOf(data, rate) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

export async function soundOf(played) {
  const server = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), logLevel: 'error' });
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage();
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
    });
    await page.goto(`${server.resolvedUrls.local[0]}scripts/sound/render.html`);
    await page.waitForFunction(() => window.render);
    const { rate, pcm, phases, cues } = await page.evaluate((day) => window.render(day), played);
    const data = Buffer.from(pcm, 'base64');
    return { rate, data, wav: wavOf(data, rate), phases, cues, problems };
  } finally {
    await browser.close();
    await server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) {
    console.error('Name the file to write: node scripts/sound/render.mjs <out.wav>');
    process.exit(1);
  }
  const { rate, data, wav, phases, cues, problems } = await soundOf();
  writeFileSync(out, wav);
  const db = (x) => (20 * Math.log10(x + 1e-9)).toFixed(1);
  for (const [i, { phase, day, from }] of phases.entries()) {
    const to = phases[i + 1]?.from ?? data.length / 4 / rate;
    let power = 0;
    let peak = 0;
    const first = Math.floor(from * rate) * 2;
    const last = Math.min(data.length / 2, Math.floor(to * rate) * 2);
    for (let k = first; k < last; k++) {
      const value = data.readInt16LE(k * 2) / 32768;
      power += value * value;
      peak = Math.max(peak, Math.abs(value));
    }
    console.log(`${from.toFixed(1).padStart(6)} s  day ${day} ${phase.padEnd(8)} level ${db(Math.sqrt(power / Math.max(1, last - first))).padStart(6)}  peak ${db(peak).padStart(6)} dBFS`);
  }
  for (const { time, name, gain } of cues) console.log(`  ${time.toFixed(2).padStart(6)} ${name} ${gain.toFixed(2)}`);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  }
}
