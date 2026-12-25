import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withPage } from './chrome.mjs';

const SPEED = 1.25;
const at = (metres) => metres / SPEED;
const DEG = Math.PI / 180;

const SHOTS = {
  mouth: { at: at(5.8), view: 'mouth' },
  'way-1': { at: at(7), view: 'bear' },
  'way-2': { at: at(10), view: 'bear' },
  'way-3': { at: at(14), view: 'bear' },
  bark: { at: at(7.4), view: 'bark' },
  ground: { at: at(9), view: 'ground' },
  up: { at: at(9), view: 'up' },
  side: { at: at(9), view: 'side' },
  end: { at: 22, view: 'bear', look: { pitch: 14 * DEG } },
  'paw-close': { at: 6.5, view: 'close' },
  'paw-against': { at: 6.5, view: 'against' },
  'paw-claws': { at: 6.5, view: 'claws' },
  'paw-bare': { at: 6.5, view: 'bare-front', bare: true },
  strip: { at: at(9), view: 'bear', frames: 6 },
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
        b.input(want.look ?? {});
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
      const ms = await page.evaluate(async (from) => {
        const b = window.__bear;
        b.view('bear');
        b.bare(false);
        b.input({});
        b.runTo('walk', from);
        await b.speed(30);
        b.runTo('walk', from);
        return b.speed(240);
      }, at(10) - 2);
      console.log(`one picture at way-2: ${ms.toFixed(2)} ms without a limit`);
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
