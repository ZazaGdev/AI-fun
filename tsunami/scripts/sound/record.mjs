import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { VIEWS } from '../../src/camera/rise.js';
import { EVENT_END, STEP } from '../../src/event/script.js';
import { TICK } from '../../src/sound/field.js';
import { PORT, cardLoad, withPage } from '../chrome.mjs';
import { POINTS, readTrace, writeTrace } from './trace.mjs';

const HELP = `Say one of
  node scripts/sound/record.mjs --trace <file> [--until=55]
  node scripts/sound/record.mjs --render <trace file> <view, or view:from-to,view:from-to> <out.wav>
Views: ${Object.keys(VIEWS).join(', ')}. The second needs no graphics card.`;
const RATE = 48000;
const PART = 5;
const words = process.argv.slice(2).filter((w) => !w.startsWith('--until='));
const until = Number(process.argv.find((w) => w.startsWith('--until='))?.slice(8) ?? EVENT_END);

function stop(message) {
  console.error(message);
  process.exit(2);
}

async function traceInPage([goal, spots, { x0, z0, spacing, wide, high }]) {
  const t = window.__tsunami;
  const times = [];
  const waters = [];
  const events = [];
  const levels = [];
  t.pause();
  t.sound.watch((time, now) => {
    const water = new Int16Array(wide * high * 3);
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
      const here = t.sim.waterAt(x0 + (i + 0.5) * spacing, z0 + (j + 0.5) * spacing);
      if (here) water.set([here.depth, here.u, here.w].map((v) => Math.max(-32000, Math.min(32000, Math.round(v * 1000)))), (j * wide + i) * 3);
    }
    times.push(time);
    waters.push(water);
    events.push([...now]);
    levels.push(spots.map(([x, , z]) => t.sim.waterAt(x, z)?.level ?? null));
  });
  await t.runTo(goal);
  const all = new Int16Array(waters.length * wide * high * 3);
  waters.forEach((one, i) => all.set(one, i * one.length));
  const bytes = new Uint8Array(all.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { times, events, levels, data: btoa(text) };
}

async function trace(file) {
  console.log(`graphics card before the run: ${cardLoad()}`);
  const got = { times: [], events: [], levels: [] };
  const waters = [];
  const problems = await withPage(async (page) => {
    const began = Date.now();
    const spots = Object.values(VIEWS).map(({ from }) => from);
    await page.evaluate(() => { window.__tsunami.pause(); window.__tsunami.restart(); });
    for (let goal = 0; goal < until;) {
      goal = Math.min(until, goal + PART);
      const { data, ...more } = await page.evaluate(traceInPage, [goal, spots, POINTS]);
      for (const [name, list] of Object.entries(more)) got[name].push(...list);
      waters.push(Buffer.from(data, 'base64'));
    }
    console.log(`${until} s of the event took ${((Date.now() - began) / 1000).toFixed(1)} s`);
  }, { ready: () => window.__tsunami?.ready });
  if (problems.length) stop(`The page's console was not clean, so the trace is not kept: ${problems.slice(0, 3).join(' | ')}`);
  writeTrace(file, got, waters);
  console.log(`${file}: ${got.times.length} ticks, ${got.events.flat().length} breaks`);
}

function readPlan(text, end) {
  return text.split(',').map((part) => {
    const [, view, from, to] = part.match(/^(\w+)(?::([\d.]+)-([\d.]+))?$/) ?? [];
    if (!VIEWS[view]) stop(`There is no view in "${part}".\n${HELP}`);
    return { view, from: Number(from ?? 0), to: Math.min(end, Number(to ?? end)) };
  });
}

async function renderInPage({ times, events, levels, data, plan, views, step, rate }) {
  const [{ createMixer, filesFor }, { CELLS: cells }] = await Promise.all([import('/src/sound/mixer.js'), import('/src/sound/field.js')]);
  const numbers = new Float32Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
  const names = Object.keys(views);
  const start = plan[0].from;
  const context = new OfflineAudioContext(2, Math.ceil((plan.at(-1).to - start) * rate), rate);
  const buffers = new Map(await Promise.all(filesFor().map(async ([name, url]) => [name, await context.decodeAudioData(await (await fetch(url)).arrayBuffer())])));
  const mixer = createMixer({ context, buffers });
  const said = [];
  const picture = (k) => {
    const time = times[k];
    const { view } = plan.findLast(({ from }) => time >= from) ?? plan[0];
    const { from: eye, to } = views[view];
    const [fx, fz] = [to[0] - eye[0], to[2] - eye[2]];
    const long = Math.hypot(fx, fz);
    const level = levels[k][names.indexOf(view)];
    const field = { number: k, power: numbers.subarray(k * 2 * cells, (k * 2 + 1) * cells), run: numbers.subarray((k * 2 + 1) * cells, (k * 2 + 2) * cells) };
    const picked = mixer.update({ field, time, eye, right: [-fz / long, fx / long], under: level !== null && level > eye[1] }, events[k]);
    said.push({ time, view, voices: mixer.voices, limited: mixer.limiter.reduction, picked: picked.map(({ name }) => name), gains: Object.fromEntries(Object.entries(mixer.levels).map(([name, one]) => [name, [one.gain, one.cutoff, one.pan]])) });
  };
  times.forEach((time, k) => {
    const at = time - start;
    if (at < 0 || at >= context.length / rate - step) return;
    if (at < step) picture(k);
    else context.suspend(at).then(() => { picture(k); context.resume(); });
  });
  const buffer = await context.startRendering();
  const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const whole = new Int16Array(buffer.length * 2);
  let clipped = 0;
  for (let i = 0; i < buffer.length; i++) {
    if (Math.max(Math.abs(left[i]), Math.abs(right[i])) >= 1) clipped++;
    whole[i * 2] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
    whole[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
  }
  const bytes = new Uint8Array(whole.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { said, clipped, data: btoa(text) };
}

function wav(bytes) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + bytes.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(bytes.length, 40);
  return Buffer.concat([head, bytes]);
}

function table(sound, said, plan) {
  const db = (v) => (20 * Math.log10(v + 1e-9)).toFixed(1).padStart(6);
  const start = plan[0].from;
  const names = Object.keys(said[0].gains);
  console.log(`time  view     dBFS limiter voices | ${names.map((n) => n.slice(0, 8).padStart(8)).join(' ')} | singles`);
  for (let at = start; at < plan.at(-1).to - 0.05; at += PART) {
    const [a, b] = [at, at + PART].map((t) => Math.min(sound.length, Math.round((t - start) * RATE) * 2));
    const here = said.filter(({ time }) => time >= at && time < at + PART);
    if (!here.length) break;
    let sum = 0;
    for (let i = a; i < b; i++) sum += (sound[i] / 32768) ** 2;
    const mean = (get) => here.reduce((s, one) => s + get(one), 0) / here.length;
    const picked = here.flatMap((one) => one.picked);
    console.log(`${String(at).padStart(4)}  ${here[0].view.padEnd(6)} ${db(Math.sqrt(sum / (b - a)))} ${mean((one) => one.limited).toFixed(1).padStart(7)} ${String(Math.max(...here.map((one) => one.voices))).padStart(6)} | ${names.map((n) => mean((one) => one.gains[n][0]).toFixed(3).padStart(8)).join(' ')} | ${picked.length} ${[...new Set(picked)].join(' ')}`);
  }
  let peak = 0;
  for (const v of sound) peak = Math.max(peak, Math.abs(v) / 32768);
  return db(peak);
}

async function render(file, planText, out) {
  const { times, events, levels, power, run } = readTrace(file);
  const plan = readPlan(planText, times.at(-1) + TICK * STEP);
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const server = await createServer({ root, logLevel: 'error', server: { port: PORT, strictPort: true, hmr: false } });
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-gpu'] });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(error.message));
    // An empty page of the same address, because the scene itself would start on the graphics card.
    await page.route('**/empty.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>empty</title>' }));
    await page.goto(`http://localhost:${PORT}/empty.html`);
    const { said, clipped, data } = await page.evaluate(renderInPage, { times, events, levels, data: Buffer.concat(power.flatMap((one, k) => [Buffer.from(one.buffer), Buffer.from(run[k].buffer)])).toString('base64'), plan, views: VIEWS, step: TICK * STEP, rate: RATE });
    const bytes = Buffer.from(data, 'base64');
    writeFileSync(out, wav(bytes));
    const sound = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    const peak = table(sound, said, plan);
    console.log(`${out}: ${(sound.length / 2 / RATE).toFixed(1)} s, peak ${peak} dBFS, ${clipped} clipped samples`);
  } finally {
    await browser.close();
    await server.close();
  }
}

const [what, ...rest] = words;
if (what === '--trace' && rest.length === 1) await trace(rest[0]);
else if (what === '--render' && rest.length === 3) await render(...rest);
else stop(HELP);
