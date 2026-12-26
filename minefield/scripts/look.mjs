import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { HIT_AT, LAST_BY } from '../src/blast/script.js';
import { truthOf } from './checks/shared.mjs';
import { cardLoad, withPage } from './chrome.mjs';

const SEED = 7;
const MIDDLE = 40;
const HOME = { zoom: 0 };
const OPENED = { clicks: [[MIDDLE, 0]], run: 3 };
const { mines } = truthOf(SEED);
const SAFE = Array.from({ length: 81 }, (_, i) => i).filter((i) => !mines.includes(i));
// Flags on every mine of a half played board.
const FLAGGED = { clicks: [[MIDDLE, 0]], run: 1.5, later: { clicks: mines.map((square) => [square, 2]), run: 2.6 } };
const at = (square) => [(square % 9 - 4) * 0.6, (Math.floor(square / 9) - 4) * 0.6];
const [x, z] = at(42);
// 35, because no plate stands just before it to hide the ball.
const [mx, mz] = at(35);
const LOST = { clicks: [[MIDDLE, 0]], run: 1.5, later: { clicks: [[mines[0], 0]], run: 4 } };
// 42, because it lies near the middle among open squares, where a blast is seen whole.
const HIT = at(42);
// Counted from the moment the hit mine goes off, which is HIT_AT after its click.
const BLAST = { clicks: [[MIDDLE, 0]], run: 1.5, later: { clicks: [[42, 0]], run: 0 }, strip: { moments: [0.02, 0.08, 0.25, 0.6, 1.5, 3].map((t) => HIT_AT + t) } };
// Two mines further off, so that the near ones still go off and their wind reaches the flags.
const FLAGS_BY_HIT = mines.filter((square) => square !== 42).sort((a, b) => Math.hypot(at(a)[0] - HIT[0], at(a)[1] - HIT[1]) - Math.hypot(at(b)[0] - HIT[0], at(b)[1] - HIT[1])).slice(2, 4).map((square) => [square, 2]);
const SPOTS = {
  blast: { view: HOME, ...BLAST },
  near: { view: { zoom: 0.5, target: [HIT[0], 0, HIT[1]] }, ...BLAST },
  // Six seconds and not less, because the last mine goes off only just before that.
  chain: { view: HOME, ...LOST, later: { clicks: [[mines[0], 0]], run: 0 }, strip: { first: 0.5, apart: 0.5, count: 12 } },
  // Twelve seconds after the last mine, which goes off before LAST_BY.
  after: { view: HOME, ...LOST, later: { clicks: [[42, 0]], run: LAST_BY + 12 } },
  crater: { view: HOME, eye: [[HIT[0] - 0.25, 1.25, HIT[1] + 0.75], [HIT[0], -0.1, HIT[1]]], ...LOST, later: { clicks: [[42, 0]], run: LAST_BY + 12 } },
  front: { view: HOME, ...BLAST, strip: { moments: [0.03, 0.07, 0.12, 0.18, 0.25, 0.4].map((t) => HIT_AT + t) } },
  around: { view: { zoom: 0.5, target: [HIT[0], 0, HIT[1]] }, ...LOST, later: { clicks: [...FLAGS_BY_HIT, [42, 0]], run: LAST_BY + 12 } },
  fresh: { view: HOME },
  narrow: { view: HOME, width: 480 },
  narrowPlayed: { view: HOME, width: 480, ...OPENED },
  opening: { view: HOME, clicks: [[MIDDLE, 0]], strip: { first: 0.3, apart: 0.1, count: 6 } },
  settling: { view: HOME, clicks: [[MIDDLE, 0]], strip: { first: 0.85, apart: 0.2, count: 6 } },
  landing: { view: { zoom: 0.55, target: [-3.4, 0, 0] }, clicks: [[MIDDLE, 0]], film: 1.0 },
  played: { view: HOME, ...OPENED },
  heap: { view: { zoom: 0.62, target: [-3.6, 0, 0.3] }, ...OPENED },
  grass: { view: { zoom: 1, target: [0, 0, 1.2] } },
  soil: { view: { zoom: 1, target: [-0.3, -0.1, 0.9] }, ...OPENED },
  cut: { view: { zoom: 0.78, target: [1.5, 0, 1.2] } },
  horizon: { view: { zoom: 1, target: [0.9, 0, -0.9] }, ...OPENED },
  plate: { view: { zoom: 0.93, target: [0, 0, -0.55] }, ...OPENED },
  plateClose: { view: { zoom: 1, target: [-0.55, 0.05, -0.6] }, ...OPENED },
  // From behind the flag, towards the sun, which shines through it: the game's own camera cannot look this way.
  flag: { view: HOME, eye: [[x + 0.55, 0.3, z - 0.8], [x, 0.24, z]], ...FLAGGED },
  flags: { view: HOME, ...FLAGGED },
  won: { view: HOME, clicks: [[MIDDLE, 0], ...SAFE.map((square) => [square, 0])], run: 4 },
  signs: { view: { zoom: 0.5, target: [0, 0, -0.3] }, clicks: [[MIDDLE, 0]], strip: { first: 0.25, apart: 0.1, count: 6 } },
  board: { view: HOME, eye: [[0.45, 1.55, -0.95], [0, 0.48, -3.3]], ...OPENED },
  lost: { view: HOME, ...LOST },
  // Ten seconds less a tenth after the first click, so that both right-hand drums turn within the strip.
  tick: { view: { zoom: 0.75, target: [0.7, 0.55, -3.3] }, clicks: [[MIDDLE, 0]], run: 9.9, strip: { first: 0.06, apart: 0.05, count: 6, crop: [560, 340, 800, 450] } },
  ring: { view: { zoom: 0.75, target: [0, 0.72, -3.3] }, key: 'r', strip: { first: 0.1, apart: 0.1, count: 6, crop: [560, 340, 800, 450] } },
  post: { view: { zoom: 0.9, target: [1.05, 0.25, -3.2] } },
  mine: { view: HOME, eye: [[mx - 0.15, 0.47, mz + 1.05], [mx, -0.08, mz]], ...LOST },
};

const FULL = { width: 1920, height: 1080 };
const WINDOWS = { '': FULL, Small: { width: 1280, height: 720 }, Narrow: { width: 560, height: 800 } };
for (const [tail, size] of Object.entries(WINDOWS)) {
  SPOTS[`words${tail}`] = { view: HOME, size, first: true };
  SPOTS[`wordsWon${tail}`] = { view: HOME, clicks: [[MIDDLE, 0], ...SAFE.map((square) => [square, 0])], run: 4, size };
  SPOTS[`wordsLost${tail}`] = { view: HOME, ...LOST, later: { ...LOST.later, run: LAST_BY + 2 }, size };
}

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith('--'));
if (!folder) throw new Error('Say where the pictures go: npm run look -- <folder outside the project> [--only=fresh,soil] [--built] [--times].');
const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const unknown = only?.filter((name) => !SPOTS[name]) ?? [];
if (unknown.length) throw new Error(`No still is called ${unknown.join(', ')}: choose from ${Object.keys(SPOTS).join(', ')}.`);
const out = resolve(folder);
await mkdir(out, { recursive: true });

async function take(spot) {
  const t = window.__minefield;
  t.hand(true);
  t.seed(spot.seed);
  if (spot.view) t.view(spot.view);
  for (const [square, button] of spot.clicks ?? []) t.click(square, button);
  const picture = async (data) => createImageBitmap(await (await fetch(data)).blob());
  if (spot.key) window.dispatchEvent(new KeyboardEvent('keydown', { key: spot.key }));
  if (spot.strip) {
    const { first, apart, moments, crop } = spot.strip;
    const count = moments?.length ?? spot.strip.count;
    if (spot.run) await t.run(spot.run);
    for (const [square, button] of spot.later?.clicks ?? []) t.click(square, button);
    const sheet = document.createElement('canvas');
    Object.assign(sheet, { width: 2880, height: Math.ceil(count / 3) * 540 });
    const context = sheet.getContext('2d');
    for (let i = 0; i < count; i++) {
      const image = await picture(await t.shoot(moments ? moments[i] - (moments[i - 1] ?? 0) : i ? apart : first));
      context.drawImage(image, ...(crop ?? [0, 0, image.width, image.height]), (i % 3) * 960, Math.floor(i / 3) * 540, 960, 540);
    }
    return sheet.toDataURL('image/png');
  }
  if (spot.film) return t.shoot(spot.film);
  if (spot.run) await t.run(spot.run);
  if (spot.later) {
    for (const [square, button] of spot.later.clicks) t.click(square, button);
    await t.run(spot.later.run);
  }
  if (spot.eye) t.eye(...spot.eye);
  const data = await t.still(24);
  if (!spot.width) return data;
  const image = await picture(data);
  const small = document.createElement('canvas');
  Object.assign(small, { width: spot.width, height: Math.round((spot.width * image.height) / image.width) });
  const context = small.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, small.width, small.height);
  return small.toDataURL('image/png');
}

async function times({ view, clicks }) {
  const t = window.__minefield;
  t.hand(true);
  t.seed(7);
  t.view(view);
  await t.run(0.5);
  for (const [square, button] of clicks ?? []) t.click(square, button);
  const found = (await t.frameTimes(150)).sort((a, b) => a - b);
  const at = (share) => found[Math.min(found.length - 1, Math.floor(share * found.length))].toFixed(1);
  return `middle ${at(0.5)} ms, 99th ${at(0.99)} ms, worst ${at(1)} ms`;
}

const { problems } = await withPage(async ({ page }) => {
  console.log(`card load: ${cardLoad()}`);
  // The first words go away for good at the first click, so their stills are taken before all others.
  const spots = Object.entries(SPOTS).filter(([name]) => !only || only.includes(name)).sort(([, a], [, b]) => (b.first ? 1 : 0) - (a.first ? 1 : 0));
  for (const [name, spot] of spots) {
    if (spot.size) await page.setViewportSize(spot.size);
    const data = await page.evaluate(take, { seed: SEED, ...spot });
    const file = join(out, `${name}.png`);
    if (spot.size) {
      // The words are in the page and not in the canvas, and they fade in over most of a second.
      await page.waitForTimeout(1200);
      await page.screenshot({ path: file });
      await page.setViewportSize(FULL);
    } else await writeFile(file, Buffer.from(data.split(',')[1], 'base64'));
    console.log(file);
  }
  if (args.includes('--times')) {
    const views = { 'usual view': { view: HOME }, 'usual view, opening': { view: HOME, clicks: [[MIDDLE, 0]] }, 'closest': { view: SPOTS.grass.view } };
    for (const [name, spot] of Object.entries(views)) console.log(`${name}: ${await page.evaluate(times, spot)} (card: ${cardLoad()})`);
  }
  console.log(JSON.stringify(await page.evaluate(() => window.__minefield.stats())));
});
if (problems.length) console.log(`console said:\n${[...new Set(problems)].slice(0, 8).join('\n')}`);
