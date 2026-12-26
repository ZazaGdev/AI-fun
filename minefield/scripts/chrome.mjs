import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

export const PORT = Number(process.env.MINEFIELD_PORT ?? 5240);
export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PATIENCE = 90000;
const CARD_FLAGS = ['--enable-unsafe-webgpu', '--force-high-performance-gpu', '--ignore-gpu-blocklist', '--mute-audio'];

export function cardLoad() {
  try {
    return execFileSync('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used', '--format=csv,noheader'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown (nvidia-smi did not answer)';
  }
}

export async function serve({ built = process.argv.includes('--built') } = {}) {
  // Left out for runs side by side, because they would write the same build at the same time.
  if (!built) await build({ root: ROOT, logLevel: 'error' });
  try {
    const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: PORT, strictPort: true } });
    return { origin: `http://localhost:${PORT}`, close: () => server.close() };
  } catch (error) {
    throw new Error(`Port ${PORT} cannot be served (${error.message}). Stop your own npm run dev or preview, or set MINEFIELD_PORT to a free port.`);
  }
}

export const launch = (flags = []) => chromium.launch({ channel: 'chrome', headless: true, args: [...CARD_FLAGS, ...flags] });

export async function openPage(origin, { size = { width: 1920, height: 1080 }, flags = [] } = {}) {
  const browser = await launch(flags);
  const problems = [];
  const strangers = [];
  try {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(PATIENCE);
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      const text = message.text();
      if (message.type() === 'error' || (message.type() === 'warning' && !/powerPreference/.test(text))) problems.push(text.slice(0, 900));
    });
    context.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(`${origin}/`) && !url.startsWith('data:') && !url.startsWith('blob:')) strangers.push(url);
    });
    await page.goto(`${origin}/#check`);
    try {
      await page.waitForFunction(() => window.__minefield?.ready);
    } catch {
      throw new Error(`The page did not get ready in ${PATIENCE / 1000} s. Its console said: ${[...new Set(problems)].slice(0, 6).join('\n') || 'nothing'}. Fix the first message, or open the page with npm run dev.`);
    }
    const card = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      return adapter && !adapter.info.isFallbackAdapter ? `${adapter.info.vendor} ${adapter.info.description || adapter.info.architecture}` : 'none';
    });
    if (!/nvidia/i.test(card)) throw new Error(`The browser got "${card}" and not the NVIDIA card, so nothing it shows counts: close other headless browsers, check the driver, run again.`);
    return { page, card, problems, strangers, close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export async function withPage(work, options) {
  const server = await serve();
  try {
    const open = await openPage(server.origin, options);
    try {
      console.log(`card: ${open.card}`);
      await work(open);
      return { problems: open.problems, strangers: open.strangers };
    } finally {
      await open.close();
    }
  } finally {
    await server.close();
  }
}
