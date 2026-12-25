import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withPage } from './chrome.mjs';
import { SPOTS } from './spots.mjs';

const words = process.argv.slice(2);
const folder = words.find((w) => !w.startsWith('--'));
const only = words.find((w) => w.startsWith('--only='))?.slice(7).split(',');
const strip = words.includes('--strip');
const width = Number(words.find((w) => w.startsWith('--width='))?.slice(8) ?? 1920);
if (!folder) {
  console.error('Say where the stills go: npm run look -- <folder outside the project> [--only=name,name] [--width=1920] [--strip]');
  process.exit(2);
}
const out = resolve(folder);
mkdirSync(out, { recursive: true });
const spots = Object.entries(SPOTS).filter(([name]) => !only || only.some((word) => name.includes(word))).sort((a, b) => a[1].at - b[1].at);
if (!spots.length) {
  console.error(`No still is called ${only}: use ${Object.keys(SPOTS).join(', ')}.`);
  process.exit(2);
}

// The smoothing over time needs this many pictures of the same place before it has settled.
const GATHER = 24;
try {
  const problems = await withPage(async (page) => {
    const info = await page.evaluate(() => ({ loaded: window.__meteor.loaded, marks: window.__meteor.marks }));
    console.log(`page ready after ${(info.loaded / 1000).toFixed(1)} s (${JSON.stringify(info.marks)})`);
    for (const [name, { at, ...spot }] of spots) {
      const pictures = await page.evaluate(async ([goal, where, gather, count]) => {
        const t = window.__meteor;
        t.pause();
        await t.byHand();
        if (t.time > goal + 1e-6) t.restart();
        await t.runTo(goal);
        t.view(where);
        for (let i = 0; i < gather; i++) await t.byHand();
        const taken = [];
        for (let k = 0; k < count; k++) {
          // Two steps of the clock are one thirtieth of a second.
          if (k) await t.byHand(2);
          taken.push(document.querySelector('canvas').toDataURL('image/png'));
        }
        return taken;
      }, [at, spot, GATHER, strip ? 6 : 1]);
      for (const [k, data] of pictures.entries()) {
        const path = join(out, strip ? `${name}-${k + 1}.png` : `${name}.png`);
        writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
        console.log(`  ${path}`);
      }
    }
    // Counted within one task, because the page's own frame loop sets the counters back to zero.
    console.log(JSON.stringify(await page.evaluate(() => {
      const t = window.__meteor;
      t.renderer.info.reset();
      t.picture.render(0);
      return t.stats();
    })));
  }, { size: { width, height: Math.round((width * 9) / 16) }, ready: () => window.__meteor?.ready });
  if (problems.length) {
    console.error(`The page's console was not clean:\n${[...new Set(problems)].slice(0, 6).join('\n')}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
