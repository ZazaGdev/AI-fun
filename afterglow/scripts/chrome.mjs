import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';
import { ORIGIN, serve } from './serve-frame.mjs';

export const SIZE = { width: 1920, height: 1080 };
const PATIENCE = 60000;
const FLAGS = ['--force-high-performance-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--mute-audio'];

export function cardLoad() {
  try {
    return execFileSync('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used', '--format=csv,noheader'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown (nvidia-smi did not answer)';
  }
}

export async function buildAndServe() {
  // Left out for runs side by side, because they would write the same build at the same time.
  if (!process.argv.includes('--built')) await build({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error' });
  const server = await serve();
  return () => {
    server.closeAllConnections();
    server.close();
  };
}

export async function openBrowser(size = SIZE) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: FLAGS });
  const problems = [];
  const strangers = [];
  async function open(path) {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(PATIENCE);
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text().slice(0, 600));
    });
    const target = path.startsWith('file:') ? path : `${ORIGIN}${path}`;
    context.on('request', (request) => {
      const url = request.url();
      // A request names no fragment, so the page itself would else be a stranger when it is opened from the disk.
      if (url !== target.split('#')[0] && !url.startsWith(`${ORIGIN}/`) && !url.startsWith('data:')) strangers.push(url);
    });
    await page.goto(target);
    return page;
  }
  return { open, problems, strangers, size, close: () => browser.close() };
}

export async function withBrowser(work) {
  const stop = await buildAndServe();
  const browser = await openBrowser();
  try {
    await work(browser);
  } finally {
    await browser.close();
    stop();
  }
}

export async function requireCard(frame) {
  const card = await frame.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'none';
  });
  if (!/nvidia/i.test(card)) throw new Error(`The browser drew with "${card}" and not the NVIDIA card, so its speed counts for nothing: close other headless browsers, check the driver, run again.`);
  return card;
}
