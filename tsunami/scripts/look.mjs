import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withPage } from './chrome.mjs';
import { SPOTS } from './spots.mjs';

const words = process.argv.slice(2);
const folder = words.find((w) => !w.startsWith('--'));
const only = words.find((w) => w.startsWith('--only='))?.slice(7).split(',');
if (!folder) {
  console.error('Say where the stills go: npm run look -- <folder outside the project> [--only=name,name]');
  process.exit(2);
}
const out = resolve(folder);
mkdirSync(out, { recursive: true });
const spots = Object.entries(SPOTS).filter(([name]) => !only || only.some((word) => name.includes(word))).sort((a, b) => a[1].at - b[1].at);
if (!spots.length) {
  console.error(`No still is called ${only}: use ${Object.keys(SPOTS).join(', ')}.`);
  process.exit(2);
}

const GATHER = 24;
// Longer than any drop lives, because spray starts from fields that are renewed only when a picture is drawn: without these
// pictures it still flew from where the water had hit at the still before.
const RENEW = 200;
try {
  const problems = await withPage(async (page) => {
    console.log(`page ready after ${(await page.evaluate(() => window.__tsunami.loaded) / 1000).toFixed(1)} s`);
    for (const [name, { at, frames = 1, apart = 6, ...spot }] of spots) {
      const pictures = await page.evaluate(async ([goal, where, gather, count, steps, renew]) => {
        const t = window.__tsunami;
        t.pause();
        await t.byHand();
        await t.runTo(goal - (gather + renew) / 60);
        t.view(where);
        for (let left; (left = Math.round((goal - t.time) * 60) - gather) > 0;) await t.byHand(Math.min(2, left));
        const taken = [];
        for (let i = 0; i < gather; i++) await t.byHand(1, 1);
        for (let i = 0; i < count; i++) {
          if (i) for (let s = 0; s < steps; s++) await t.byHand(1, 1);
          taken.push(document.querySelector('canvas').toDataURL('image/png'));
        }
        return taken;
      }, [at, spot, GATHER, frames, apart, RENEW]);
      pictures.forEach((data, i) => {
        const path = join(out, frames > 1 ? `${name}-${i + 1}.png` : `${name}.png`);
        writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
        console.log(`  ${path}`);
      });
    }
  }, { ready: () => window.__tsunami?.ready });
  if (problems.length) {
    console.error(`The page's console was not clean:\n${[...new Set(problems)].slice(0, 6).join('\n')}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
