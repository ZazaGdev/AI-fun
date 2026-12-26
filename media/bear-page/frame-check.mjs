import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(new URL('../../bear/package.json', import.meta.url))('playwright');

const BASE = '/some/sub/folder/';
const SITE_REPORT = 'D:/SideProjects/benchmarker/website/build-lib/drawn-report.ts';
const FLAGS = ['--enable-unsafe-webgpu', '--force-high-performance-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=document-user-activation-required'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const DESK = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const PATIENCE = 90000;

const word = (name) => process.argv.find((one) => one.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = word('only');
const shots = word('shots');
const root = fileURLToPath(new URL('build', import.meta.url));
if (!existsSync(join(root, 'index.html'))) throw new Error(`There is no index.html in ${root}: make it as "Making it again" in the README.md beside this script says.`);
if (shots) mkdirSync(shots, { recursive: true });

let bad = 0;
const expect = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${more ? `: ${more}` : ''}`);
};
const note = (text) => console.log(`note  ${text}`);

function siteReport() {
  if (!existsSync(SITE_REPORT)) return '';
  const source = readFileSync(SITE_REPORT, 'utf8').split('=> `')[1].split('`;')[0];
  return source.replace('${DRAWN_REPORT_MARKER}', 'agentbattle-drawn-report').replace('${withoutCanvas}', '');
}
const report = siteReport();

const HOLDER = `<!doctype html><meta charset="utf-8"><title>Bear in its locked frame</title><link rel="icon" href="data:,">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100vw;height:100vh;display:block}</style>
<script>window.said=[];addEventListener('message',(e)=>said.push(e.data.type))</script>
<body><iframe sandbox="allow-scripts" src="${BASE}index.html"></iframe></body>`;

function serve(open) {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path === '/holder') return response.writeHead(200, { 'content-type': TYPES['.html'] }).end(HOLDER);
    const file = join(root, path.slice(BASE.length));
    if (!path.startsWith(BASE) || !file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
    let body = readFileSync(file);
    if (report && file.endsWith('index.html')) body = Buffer.from(body.toString().replace('<head>', () => `<head><script>${report}</script>`));
    server.sent += body.length;
    return response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'content-security-policy': 'sandbox allow-scripts',
      ...(open ? { 'access-control-allow-origin': '*' } : {}),
    }).end(body);
  });
  server.sent = 0;
  return new Promise((done) => server.listen(0, () => done(server)));
}

async function visit(work, { size = DESK, touch = false, noCard = false, open = true } = {}) {
  const server = await serve(open);
  const origin = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: FLAGS });
  try {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
    const talk = [];
    context.on('request', (r) => {
      if (!r.url().startsWith(`${origin}/`) && !/^(data|blob):/.test(r.url())) talk.push(`asked for ${r.url()}`);
    });
    if (noCard) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
    const page = await context.newPage();
    page.on('pageerror', (e) => talk.push(`error ${e.message}`));
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type()) && !/powerPreference/.test(m.text())) talk.push(`${m.type()} ${m.text().slice(0, 300)}`);
    });
    const from = performance.now();
    await page.goto(`${origin}/holder`);
    const frame = await (await page.waitForSelector('iframe')).contentFrame();
    await work({
      page, frame, talk, server,
      message: () => frame.evaluate(() => document.getElementById('message').textContent),
      state: () => frame.evaluate(() => { const { phase, caught, paused, time } = window.__bear.state(); return { phase, caught, paused, time }; }),
      sound: (wanted) => frame.waitForFunction((want) => window.__bear.sound.context?.state === want, wanted, { timeout: 8000 }).then(() => true, () => false),
      ready: () => frame.waitForFunction(() => window.__bear?.ready, null, { timeout: PATIENCE }).then(() => ((performance.now() - from) / 1000).toFixed(1), () => null),
      shot: (name) => shots && page.screenshot({ path: join(shots, `${name}.png`) }),
    });
  } finally {
    await browser.close();
    server.close();
  }
}

const said = (talk) => [...new Set(talk)].slice(0, 4).join(' | ');

const RUNS = {
  card: () => visit(async ({ page, frame, talk, server, message, state, sound, ready, shot }) => {
    const seconds = await ready();
    expect('loads in the locked frame', seconds !== null, seconds ? `${seconds} s, ${(server.sent / 1e6).toFixed(1)} MB from this PC` : await message());
    if (!seconds) return;
    expect('the frame is locked', await frame.evaluate(() => self.origin === 'null'));
    if (report) {
      await page.waitForFunction(() => window.said.includes('agentbattle:drawn'), null, { timeout: 10000 }).catch(() => {});
      expect('the frame says it is drawn, as the website asks', await page.evaluate(() => window.said.includes('agentbattle:drawn')));
    } else note(`the website's report script is not at ${SITE_REPORT}: NOT RUN, "the frame says it is drawn"`);
    await frame.waitForFunction(() => window.__bear.state().phase === 'bed');
    await shot('1-bed');
    await page.mouse.click(DESK.width / 2, DESK.height / 2);
    await page.waitForTimeout(300);
    expect('a click gets the bear up', (await state()).phase === 'stretch');
    expect('the click starts the sound', await sound('running'));

    await frame.evaluate(() => { window.__bear.runTo('fishing', 2); window.__bear.play(); });
    const until = Date.now() + 25000;
    let clicks = 0;
    while (Date.now() < until && (await state()).caught < 2) {
      const at = await frame.evaluate(() => {
        const s = window.__bear.state();
        const far = (p) => Math.hypot(...p);
        if (s.doing !== 'free') return null;
        return s.things.filter((one) => !one.kept && far(one.place) < 3.5 && one.place[1] > -0.5).map((one) => window.__bear.onScreen(one.place)).find((p) => p && Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9) ?? null;
      });
      if (at) {
        await page.mouse.click(((at.x + 1) / 2) * DESK.width, ((1 - at.y) / 2) * DESK.height);
        clicks++;
        await page.waitForTimeout(200);
      } else await page.waitForTimeout(10);
    }
    await shot('2-fishing');
    const { caught } = await state();
    expect('clicks on fish catch them', caught >= 2, `${caught} fish with ${clicks} clicks`);

    await page.keyboard.press('p');
    await page.waitForTimeout(200);
    const { time } = await state();
    await page.waitForTimeout(400);
    expect('P holds the day and the sound', (await state()).time === time && await sound('suspended'));
    await page.keyboard.press('p');
    expect('P goes on', await sound('running') && (await state()).time > time);
    await page.keyboard.press('m');
    const off = await sound('suspended');
    await page.keyboard.press('m');
    expect('M switches the sound off and on', off && await sound('running'));

    await frame.evaluate(() => { window.__bear.runTo('asleep', 8); window.__bear.play(); });
    expect('after the night day 2 begins', await frame.waitForFunction(() => window.__bear.state().day === 2, null, { timeout: 15000 }).then(() => true, () => false));
    expect('nothing in the console, no outside address', !talk.length, said(talk));
  }),

  'no-header': () => visit(async ({ page, talk, message, frame }) => {
    await page.waitForTimeout(8000);
    const started = await frame.evaluate(() => Boolean(window.__bear));
    expect('without Access-Control-Allow-Origin it does not start, so the header is needed', !started && talk.some((line) => /CORS/.test(line)), `the page stays at "${await message()}"`);
  }, { open: false }),

  'no-webgpu': () => visit(async ({ page, message, shot, talk }) => {
    await page.waitForTimeout(5000);
    expect('without WebGPU the page says what it needs', /WebGPU/.test(await message()), `"${await message()}"`);
    note(`without WebGPU the frame sent ${(await page.evaluate(() => window.said)).join(', ') || 'nothing'}; console: ${said(talk)}`);
    await shot('no-webgpu');
  }, { noCard: true }),

  phone: () => visit(async ({ page, frame, message, state, ready, shot, talk }) => {
    const seconds = await ready();
    if (!seconds) return note(`emulated phone: did not load, the page says "${await message()}"`);
    await frame.waitForFunction(() => window.__bear.state().phase === 'bed');
    await shot('phone-1-bed');
    await page.touchscreen.tap(PHONE.width / 2, PHONE.height / 2);
    await page.waitForTimeout(300);
    note(`emulated phone: loads in ${seconds} s; after a tap the bear is in "${(await state()).phase}"`);
    await frame.evaluate(() => { window.__bear.runTo('fishing', 16); window.__bear.play(); });
    await page.waitForTimeout(400);
    await shot('phone-2-fishing');
    return expect('emulated phone: nothing in the console', !talk.length, said(talk));
  }, { size: PHONE, touch: true }),
};

if (only && !RUNS[only]) throw new Error(`There is no run "${only}": use --only=${Object.keys(RUNS).join('|')}, or leave it out for all.`);
// The timed run goes alone, because the others would make its loading time longer.
if (!only || only === 'card') await RUNS.card();
await Promise.all(Object.keys(RUNS).filter((name) => name !== 'card' && (!only || only === name)).map((name) => RUNS[name]()));
console.log(bad ? `${bad} checks failed` : 'no check failed');
process.exitCode = bad ? 1 : 0;
