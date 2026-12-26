// So that a screenshot needs no decoding: a plain dark page packs into a few thousand bytes, the meadow into more than a million.
const PLAIN_BYTES = 60000;
const FIX = 'keep #cover of index.html opaque over the whole window until cover.lift(), which src/main.js calls only after the last warm picture';

// Run before the page's own scripts, and once a frame, because each warm picture is on the screen for one frame only.
function watch() {
  const seen = (window.__cover = { frames: 0, bare: [] });
  const look = () => {
    const cover = document.getElementById('cover');
    if (performance.getEntriesByName('Loading: done').length) return;
    if (cover) {
      seen.frames++;
      const style = getComputedStyle(cover);
      const over = [[2, 2], [innerWidth / 2, innerHeight / 2], [innerWidth - 2, innerHeight - 2], [innerWidth / 2, innerHeight - 30]].every(([x, y]) => cover.contains(document.elementFromPoint(x, y)));
      if (!over || style.opacity !== '1' || style.visibility !== 'visible') seen.bare.push(performance.getEntriesByType('mark').at(-1)?.name ?? 'before the first step');
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

const LOSE_AT = 'Loading: the grass';

function loseAt(at) {
  const ask = GPUAdapter.prototype.requestDevice;
  let lose = () => {};
  GPUAdapter.prototype.requestDevice = async function (...given) {
    const device = await ask.apply(this, given);
    // A loss of our own, because three overlooks the one that destroy() gives.
    Object.defineProperty(device, 'lost', { value: new Promise((done) => (lose = done)) });
    return device;
  };
  const mark = performance.mark.bind(performance);
  performance.mark = (name, options) => {
    if (name === at) lose({ reason: 'unknown', message: 'lost by the check' });
    return mark(name, options);
  };
}

async function cardLost(page, out) {
  const visitor = await page.context().newPage();
  await visitor.addInitScript(loseAt, LOSE_AT);
  await visitor.goto(new URL('/#check', page.url()).href);
  await visitor.waitForFunction(() => performance.getEntriesByName('Loading: the picture').length, null, { timeout: 120000 });
  await visitor.waitForTimeout(10000);
  const after = await visitor.evaluate(() => ({
    said: document.getElementById('message').textContent,
    over: !document.getElementById('cover').classList.contains('gone'),
    plays: Boolean(window.__minefield),
  }));
  out.expect('a card lost while loading leaves its message up and starts no game', after.over && !after.plays && /graphics card stopped/.test(after.said), `"${after.said.slice(0, 60)}", cover ${after.over ? 'up' : 'gone'}, game ${after.plays ? 'started' : 'not started'}`, 'keep fail() of src/ui/cover.js final, and return from start() in src/main.js once the card is lost');
  await visitor.close();
}

export async function loading(page, out) {
  await cardLost(page, out);
  const visitor = await page.context().newPage();
  const said = [];
  visitor.on('pageerror', (error) => said.push(error.message));
  visitor.on('console', (message) => message.type() === 'error' && said.push(message.text()));
  await visitor.addInitScript(watch);
  await visitor.goto(new URL('/', page.url()).href);
  let shots = 0;
  let largest = 0;
  const lifted = () => visitor.evaluate(() => document.getElementById('cover').classList.contains('gone'));
  for (const from = Date.now(); Date.now() - from < 120000;) {
    const png = await visitor.screenshot();
    if (await lifted()) break;
    shots++;
    largest = Math.max(largest, png.length);
    await visitor.waitForTimeout(250);
  }
  const { frames, bare } = await visitor.evaluate(() => window.__cover);
  out.expect('nothing of the warm-up is seen while loading', (await lifted()) && frames > 8 && !bare.length && shots > 0 && largest < PLAIN_BYTES, `${frames} frames watched, ${bare.length} bare${bare.length ? ` (first after "${bare[0]}")` : ''}, ${shots} screenshots, the largest ${largest} bytes`, FIX);
  await visitor.waitForTimeout(1000);
  const after = await visitor.evaluate(() => {
    const cover = document.getElementById('cover');
    return { hidden: getComputedStyle(cover).visibility === 'hidden', canvas: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName, fade: getComputedStyle(cover).transitionDuration };
  });
  out.expect('then it fades in 0.6 s and the field takes the pointer', after.hidden && after.canvas === 'CANVAS' && after.fade.startsWith('0.6s'), `${after.fade}, ${after.canvas} at the middle`, 'see #cover.gone in src/ui/page.css');
  out.expect('loading as a visitor says nothing in the console', !said.length, said.slice(0, 3).join(' | '), 'fix the first message');
  await visitor.close();
}
