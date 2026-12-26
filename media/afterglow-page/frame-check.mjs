// node media/afterglow-page/frame-check.mjs [--shots=<folder>]
// The build of the page kit in the website's own kind of frame, with its headers and its drawn report, once as the site
// locks its games now and once with the mouse lock allowed. `npm run check` in afterglow\ checks the game itself.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(new URL('../../afterglow/node_modules/playwright/index.mjs', import.meta.url));

const BASE = '/some/sub/folder/';
const PORT = Number(process.env.AFTERGLOW_PORT ?? 5247);
const ORIGIN = `http://localhost:${PORT}`;
const SITE_REPORT = 'D:/SideProjects/benchmarker/website/build-lib/drawn-report.ts';
const DESK = { width: 1280, height: 720 };
const page = readFileSync(fileURLToPath(new URL('build/index.html', import.meta.url)), 'utf8');
const shots = process.argv.find((word) => word.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });

let bad = 0;
const expect = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${more === '' ? '' : `: ${more}`}`);
};

if (!existsSync(SITE_REPORT)) throw new Error(`${SITE_REPORT} is gone, so the site's loading picture cannot be tried. Find where the website keeps its drawn report and set SITE_REPORT.`);
const report = readFileSync(SITE_REPORT, 'utf8').split('=> `')[1].split('`;')[0].replace('${DRAWN_REPORT_MARKER}', 'agentbattle-drawn-report').replace('${withoutCanvas}', '');
const served = page.replace('<head>', () => `<head><script>${report}</script>`);

const holder = (lock, hash) => `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100vw;height:100vh;display:block}</style>
<script>window.said=[];addEventListener('message',(e)=>said.push(e.data.type))</script>
<body><script>const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts${lock ? ' allow-pointer-lock' : ''}');f.src='${BASE}${lock ? 'lock/' : ''}index.html${hash}';document.body.append(f)</script></body>`;

const server = createServer((request, response) => {
  const url = new URL(request.url, ORIGIN);
  const send = (body, more = {}) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...more }).end(body);
  if (url.pathname === '/holder') return send(holder(url.searchParams.has('lock'), `#${url.searchParams.get('hash') ?? ''}`));
  if (!url.pathname.startsWith(BASE)) return response.writeHead(404).end();
  return send(served, { 'access-control-allow-origin': '*', 'content-security-policy': `sandbox allow-scripts${url.pathname.includes('/lock/') ? ' allow-pointer-lock' : ''}` });
});
await new Promise((done, failed) => {
  server.once('error', (error) => failed(new Error(`Port ${PORT} cannot be served (${error.code}): set AFTERGLOW_PORT to a free port.`)));
  server.listen(PORT, 'localhost', done);
});

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--force-high-performance-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--mute-audio'] });

async function open(name, query, options = {}, before) {
  const context = await browser.newContext({ viewport: DESK, ...options });
  const tab = await context.newPage();
  const problems = [];
  const strangers = [];
  tab.on('pageerror', (error) => problems.push(error.message));
  tab.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(message.text().slice(0, 300)));
  context.on('request', (request) => !/^data:|^blob:/.test(request.url()) && !request.url().startsWith(`${ORIGIN}/`) && strangers.push(request.url()));
  if (before) await tab.addInitScript(before);
  const from = Date.now();
  await tab.goto(`${ORIGIN}/holder?${query}`);
  const drawn = await tab.waitForFunction(() => window.said.includes('agentbattle:drawn'), null, { timeout: 12000 }).then(() => Date.now() - from, () => null);
  const words = () => tab.frames()[1].evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
  const mode = () => tab.frames()[1].evaluate(() => document.body.dataset.mode);
  const shot = (what) => (shots ? tab.screenshot({ path: join(shots, `${name}-${what}.png`) }) : null);
  const end = async (known = /^$/) => {
    const said = [...new Set(problems)].filter((text) => !known.test(text));
    expect(`${name}: nothing unexpected in the console`, !said.length, said.join(' | '));
    expect(`${name}: no request to another address`, !strangers.length, strangers.join(', '));
    await context.close();
  };
  return { tab, drawn, words, mode, shot, end };
}

async function play(name, query, lock) {
  const { tab, drawn, words, mode, shot, end } = await open(name, query);
  expect(`${name}: the frame says it is drawn`, drawn !== null, `${drawn} ms after the page was asked for, from this PC`);
  expect(`${name}: the start screen`, /AFTERGLOW/i.test(await words()) && (await mode()) === 'start', (await words()).slice(0, 90));
  await shot('start');
  const { width, height } = DESK;
  await tab.mouse.click(width / 2, height / 2);
  await tab.waitForTimeout(700);
  expect(`${name}: a click begins`, (await mode()) === 'playing', await mode());
  const locked = await tab.frames()[1].evaluate(() => Boolean(document.pointerLockElement));
  expect(`${name}: the mouse is ${lock ? 'caught' : 'not caught'}`, locked === lock, locked);
  await tab.mouse.click(width / 2, height / 2);
  await tab.waitForTimeout(300);
  await shot('playing');
  await tab.keyboard.press('Escape');
  await tab.waitForTimeout(500);
  expect(`${name}: Esc pauses`, (await mode()) === 'paused', await mode());
  // Chrome refuses a new lock for a little over a second after Esc.
  await tab.waitForTimeout(1400);
  await tab.mouse.click(width / 2, height / 2);
  await tab.waitForTimeout(500);
  expect(`${name}: a click goes on`, (await mode()) === 'playing', await mode());
  await tab.keyboard.press('m');
  await tab.waitForTimeout(150);
  expect(`${name}: M switches the sound off`, /sound off/i.test(await words()), '');
  await end();
}

async function without(name, options, before, sentence) {
  const { drawn, words, shot, end } = await open(name, '', options, before);
  expect(`${name}: says why it does not run`, sentence.test(await words()), await words());
  console.log(`note  ${name}: the frame ${drawn === null ? 'never says it is drawn, so the site keeps its loading picture over this sentence until its own limit' : 'says it is drawn'}`);
  await shot('sentence');
  await end(/Error creating WebGL context/);
}

function noGraphics() {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function context(type, ...rest) {
    return /webgl/.test(type) ? null : real.call(this, type, ...rest);
  };
}

try {
  await Promise.all([play('as the site is now', '', false), play('with the mouse lock', 'lock&hash=lock', true), play('second place', 'lock&hash=lock%262', true)]);
  await Promise.all([
    without('phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, undefined, /needs a mouse and a keyboard/),
    without('no graphics', {}, noGraphics, /cannot draw the station/),
  ]);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
console.log(bad ? `${bad} checks failed` : 'no check failed');
process.exit(bad ? 1 : 0);
