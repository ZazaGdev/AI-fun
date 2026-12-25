import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withPage } from './chrome.mjs';

const EYES = { view: 'bear' };
const SHOTS = {
  'eyes-1': { ...EYES, at: 2.55 },
  'eyes-2': { ...EYES, at: 2.85 },
  'eyes-3': { ...EYES, at: 3.15 },
  'eyes-4': { ...EYES, at: 3.45 },
  close: { at: 0.9, view: 'close' },
  side: { at: 0.9, view: 'side' },
  against: { at: 0.9, view: 'against' },
  forearm: { at: 0.9, view: 'forearm' },
  claws: { at: 0.9, view: 'claws' },
  'bare-front': { at: 0.9, view: 'bare-front', bare: true },
  'bare-side': { at: 0.9, view: 'bare-side', bare: true },
  strip: { at: 2.75, view: 'bear', frames: 6 },
};

const words = process.argv.slice(2);
const folder = words.find((w) => !w.startsWith('--'));
const only = words.find((w) => w.startsWith('--only='))?.slice(7).split(',');
if (!folder) {
  console.error('Say where the stills go: npm run look -- <folder outside the project> [--only=name,name] [--speed]');
  process.exit(2);
}
const out = resolve(folder);
mkdirSync(out, { recursive: true });
const shots = Object.entries(SHOTS).filter(([name]) => !only || only.some((word) => name.startsWith(word)));
if (!shots.length && !words.includes('--speed')) {
  console.error(`No still is called ${only}: use ${Object.keys(SHOTS).join(', ')}.`);
  process.exit(2);
}

const GATHER = 32;
try {
  const problems = await withPage(async (page) => {
    const info = await page.evaluate(() => ({ loaded: window.__bear.loaded, marks: window.__bear.marks }));
    console.log(`page ready after ${(info.loaded / 1000).toFixed(1)} s (${JSON.stringify(info.marks)})`);
    for (const [name, shot] of shots) {
      const pictures = await page.evaluate(async ([want, gather]) => {
        const b = window.__bear;
        await b.byHand();
        b.runTo('walk', want.at);
        b.view(want.view);
        b.bare(Boolean(want.bare));
        for (let i = 0; i < gather; i++) await b.byHand();
        const taken = [];
        for (let k = 0; k < (want.frames ?? 1); k++) {
          if (k) await b.byHand(2);
          taken.push(document.querySelector('canvas').toDataURL('image/png'));
        }
        return taken;
      }, [shot, GATHER]);
      for (const [k, data] of pictures.entries()) {
        const path = join(out, shot.frames ? `${name}-${k + 1}.png` : `${name}.png`);
        writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
        console.log(`  ${path}`);
      }
    }
    if (words.includes('--speed')) {
      const ms = await page.evaluate(async () => {
        const b = window.__bear;
        b.view('bear');
        b.bare(false);
        b.runTo('walk', 1);
        await b.speed(30);
        return b.speed(240);
      });
      console.log(`one picture: ${ms.toFixed(2)} ms without a limit`);
      console.log(JSON.stringify(await page.evaluate(() => {
        window.__bear.renderer.info.reset();
        window.__bear.picture.render(0);
        return window.__bear.stats();
      })));
    }
  }, { size: { width: 1920, height: 1080 }, ready: () => window.__bear?.ready });
  if (problems.length) {
    console.error(`The page's console was not clean:\n${[...new Set(problems)].slice(0, 6).join('\n')}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
