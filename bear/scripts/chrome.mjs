import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

export const PORT = Number(process.env.BEAR_PORT ?? 5250);
const PATIENCE = 90000;
const CARD_FLAGS = ['--enable-unsafe-webgpu', '--force-high-performance-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--enable-webgpu-developer-features'];

export function cardLoad() {
  try {
    return execFileSync('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used', '--format=csv,noheader'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown (nvidia-smi did not answer)';
  }
}

export async function withPage(work, { path = '/', size = { width: 1920, height: 1080 }, flags = [], ready, framed = false }) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  await build({ root, logLevel: 'error' });
  const server = await preview({ root, logLevel: 'error' });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...CARD_FLAGS, ...flags] });
  const problems = [];
  try {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
    page.setDefaultTimeout(PATIENCE);
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      const text = message.text();
      if (message.type() === 'error' || (message.type() === 'warning' && /WGSL|Invalid|validation|TSL|THREE/i.test(text) && !/powerPreference/.test(text))) problems.push(text.slice(0, 1200));
    });
    page.on('request', (request) => {
      if (!/^(https?:\/\/localhost[:/]|blob:|data:)/.test(request.url())) problems.push(`The page asked for ${request.url()}, but it has to run with nothing from outside.`);
    });
    const address = `http://localhost:${PORT}${path}`;
    let game = page;
    if (framed) {
      const around = `http://localhost:${PORT}/around-the-frame`;
      const body = `<body style="margin:0"><iframe sandbox="allow-scripts" src="${address}" style="border:0;width:100vw;height:100vh"></iframe>`;
      await page.route(around, (route) => route.fulfill({ contentType: 'text/html', body }));
      await page.goto(around);
      game = page.frames().find((one) => one !== page.mainFrame());
    } else await page.goto(address);
    try {
      await game.waitForFunction(ready, undefined, { timeout: PATIENCE });
    } catch {
      throw new Error(`The page did not get ready in ${PATIENCE / 1000} s. Its console said: ${[...new Set(problems)].slice(0, 6).join('\n') || 'nothing'}. Fix the first message, or open the page with npm run dev.`);
    }
    const card = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      return adapter && !adapter.info.isFallbackAdapter ? `${adapter.info.vendor} ${adapter.info.description || adapter.info.architecture}` : 'none';
    });
    if (!/nvidia/i.test(card)) throw new Error(`The browser got "${card}" and not the NVIDIA card, so nothing it shows counts: close other headless browsers, check the driver, run again.`);
    console.log(`card: ${card}`);
    await work(page, problems, game);
  } finally {
    await browser.close();
    await server.close();
  }
  return problems;
}
