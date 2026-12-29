import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

// Not the page's own port, so that a look never fights with a page that is open.
export const PORT = Number(process.env.PC_PORT ?? 5241);
const PATIENCE = 90000;
export const CARD_FLAGS = ['--enable-unsafe-webgpu', '--force-high-performance-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--enable-webgpu-developer-features'];

export function cardLoad() {
  try {
    return execFileSync('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used', '--format=csv,noheader'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown (nvidia-smi did not answer)';
  }
}

export async function withPage(work, { path = '/', size = { width: 1920, height: 1080 }, flags = [], ready }) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  // A folder for each port, or two runs side by side empty each other's build.
  const into = { root, logLevel: 'error', build: { outDir: `node_modules/.site-${PORT}` }, preview: { port: PORT } };
  await build(into);
  const server = await preview(into);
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
    await page.goto(`http://localhost:${PORT}${path}`);
    try {
      await page.waitForFunction(ready);
    } catch {
      throw new Error(`The page did not get ready in ${PATIENCE / 1000} s. Its console said: ${[...new Set(problems)].slice(0, 6).join('\n') || 'nothing'}. Fix the first message, or open the page with npm run dev.`);
    }
    const card = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      return adapter && !adapter.info.isFallbackAdapter ? `${adapter.info.vendor} ${adapter.info.description || adapter.info.architecture}` : 'none';
    });
    if (card === 'none') throw new Error('The browser got no real graphics card, so nothing it shows counts: close other headless browsers, check the driver, run again.');
    console.log(`card: ${card}`);
    await work(page, problems);
  } finally {
    await browser.close();
    await server.close();
  }
  return problems;
}
