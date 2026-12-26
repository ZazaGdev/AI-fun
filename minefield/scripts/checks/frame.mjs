import { EVERY, FIRST } from './shared.mjs';

const PATIENCE = 120000;
const SIZE = { width: 900, height: 506 };
const FOLDED = { width: 0, height: 0 };
const FIX = 'run npm run dev, put the page into <iframe sandbox="allow-scripts"> and read its console';

// The page as the website holds it: in a frame that may run scripts and nothing else, loaded while it is folded away.
export async function lockedFrame(page, out) {
  const visitor = await page.context().newPage();
  const said = [];
  visitor.on('pageerror', (error) => said.push(error.message));
  visitor.on('console', (message) => (message.type() === 'error' || (message.type() === 'warning' && !/powerPreference/.test(message.text()))) && said.push(message.text().slice(0, 300)));
  const size = (to) => visitor.evaluate(({ width, height }) => Object.assign(document.querySelector('iframe').style, { width: `${width}px`, height: `${height}px` }), to);
  // Held by a page of the game's own address, because a frame inside about:blank is given no WebGPU.
  const holder = '<body style="margin:0"><iframe sandbox="allow-scripts" style="border:0;width:0;height:0" src="/#check"></iframe></body>';
  await visitor.route('**/holder', (route) => route.fulfill({ contentType: 'text/html', body: holder }));
  await visitor.goto(new URL('/holder', page.url()).href);
  const frame = await (await visitor.$('iframe')).contentFrame();
  await frame.waitForFunction(() => window.__minefield?.ready, null, { timeout: PATIENCE, polling: 500 });
  await visitor.waitForTimeout(1000);
  await size(SIZE);
  await visitor.waitForTimeout(1000);

  const state = () => frame.evaluate(() => window.__minefield.state());
  const click = async (square, button = 'left') => {
    const [x, y] = await frame.evaluate((which) => window.__minefield.screen(which), square);
    await visitor.mouse.click(x, y, { button });
  };
  await click(FIRST);
  const opened = (await state()).open;
  const closed = EVERY.find((i) => !opened.includes(i));
  await click(closed, 'right');
  const flagged = (await state()).flagged;
  await visitor.keyboard.press('r');
  await visitor.waitForTimeout(500);
  const anew = await state();
  out.expect('in the locked frame a click opens, a right click flags and R starts again', opened.length > 0 && flagged.join() === String(closed) && anew.phase === 'fresh' && !anew.flagged.length, `${opened.length} open, flags on ${flagged.join() || 'none'}, then ${anew.phase}`, FIX);

  const drawn = () => frame.evaluate(() => window.__minefield.stats().pictures);
  await size(FOLDED);
  await visitor.waitForTimeout(3000);
  const folded = await drawn();
  await visitor.waitForTimeout(1000);
  const still = (await drawn()) - folded;
  await size(SIZE);
  await visitor.waitForTimeout(1500);
  const shown = (await drawn()) - folded - still;
  out.expect('folded away it draws nothing, and draws again when it is shown', still === 0 && shown > 10, `${still} pictures in a second folded, ${shown} after`, 'see fit() in src/picture/scale.js and loop() in src/main.js');
  out.expect('loading folded, playing in the frame and folding it say nothing in the console', !said.length, `${said.length} messages ${[...new Set(said)].slice(0, 2).join(' | ')}`, FIX);
  await visitor.close();
}
