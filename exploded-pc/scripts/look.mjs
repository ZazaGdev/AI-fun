import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { KEYS } from '../src/camera/views.js';
import { cardLoad, withPage } from './chrome.mjs';

const words = process.argv.slice(2);
const value = (name) => words.find((w) => w.startsWith(`--${name}=`))?.slice(name.length + 3);
const list = (name) => value(name)?.split(',').map(Number);
const folder = words.find((w) => !w.startsWith('--'));
if (!folder) {
  console.error('Say where the stills go: npm run look -- <folder outside the project> [--only=closed,side] [--share=0,0.5,1] [--run=0,4.5] [--portrait] [--width=1920] [--height=1080] [--views=<json of name to {from, to, fov, up}>] [--labels] [--pace]');
  process.exit(2);
}
const portrait = words.includes('--portrait');
const labels = words.includes('--labels');
const width = Number(value('width') ?? (portrait ? 1080 : 1920));
const height = Number(value('height') ?? Math.round(portrait ? (width * 16) / 9 : (width * 9) / 16));
const file = value('views');
const only = value('only')?.split(',');
const shares = list('share');
const moments = list('run');
const out = resolve(folder);
mkdirSync(out, { recursive: true });
const spots = file ? JSON.parse(readFileSync(file, 'utf8')) : Object.fromEntries(KEYS.map((name) => [name, name]));
const views = Object.keys(spots).filter((name) => !only || only.includes(name));
if (!views.length) {
  console.error(`No view is called ${only}: use ${Object.keys(spots).join(', ')}.`);
  process.exit(2);
}

const tail = portrait ? '-tall' : '';
const number = (v) => v.toFixed(2).padStart(5, '0');
let shots;
if (moments) shots = moments.map((t) => ({ name: `run-${number(t)}${tail}`, run: t }));
else {
  shots = (shares ?? [null]).flatMap((share) => views.map((view) => ({
    name: `${view}${share === null ? '' : `-${number(share)}`}${tail}`, share: share ?? (['apart', 'card', 'block', 'fan'].includes(view) && !file ? 1 : 0), view: spots[view],
  })));
}

// The smoothing over time needs this many pictures of the same place before it has settled. In the run they are
// pictures of the half second before, so that a smear of the moving parts shows.
const GATHER = 32;
try {
  const problems = await withPage(async (page) => {
    console.log(`ready after ${(await page.evaluate(() => window.__pc.loaded)) / 1000} s, card ${cardLoad()}`);
    if (!labels) await page.keyboard.press('h');
    else await page.addStyleTag({ content: '#bar { display: none; }' });
    for (const shot of shots) {
      const data = await page.evaluate(async ([{ run, share, view }, gather, dom]) => {
        const pc = window.__pc;
        pc.pause();
        if (run === undefined) {
          await pc.byHand();
          pc.apart(share);
          pc.view(view);
          for (let i = 0; i < gather; i++) await pc.byHand();
        } else {
          for (let i = gather - 1; i >= 0; i--) {
            pc.run(run - i / 60);
            await pc.byHand();
          }
        }
        return dom ? null : document.querySelector('canvas').toDataURL('image/png');
      }, [shot, GATHER, labels]);
      const path = join(out, `${shot.name}.png`);
      writeFileSync(path, data ? Buffer.from(data.split(',')[1], 'base64') : await page.screenshot());
      console.log(`  ${path} ${JSON.stringify(await page.evaluate(() => window.__pc.stats()))}`);
    }
    if (words.includes('--pace')) {
      for (const share of [0, 1]) {
        const rate = await page.evaluate(async (at) => {
          const pc = window.__pc;
          pc.view(at ? 'apart' : 'closed');
          pc.apart(at);
          await pc.pace(1);
          return pc.pace(3);
        }, share);
        console.log(`  ${share ? 'apart' : 'closed'}: ${rate.toFixed(1)} pictures a second, card ${cardLoad()}`);
      }
    }
  }, { size: { width, height }, ready: () => window.__pc?.ready });
  if (problems.length) {
    console.error(`The page's console was not clean:\n${[...new Set(problems)].slice(0, 8).join('\n')}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
