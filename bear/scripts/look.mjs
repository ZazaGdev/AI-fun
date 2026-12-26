import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withPage } from './chrome.mjs';
import { restShoulder } from '../src/body/arm.js';
import { headAt, pawAt } from '../src/body/gait.js';

const SPEED = 1.25;
// The walk eases in over its first moments, which costs it this much time.
const LATE = 0.4;
const at = (metres) => metres / SPEED;
const DEG = Math.PI / 180;

const CAUGHT = { yaw: -0.03, pitch: 0.26 };

// The moment of the walk where a wrist is furthest from its shoulder, which is where an arm would come apart.
function biggestStep() {
  let found = { far: 0 };
  for (let time = 1; time < 13; time += 0.01) {
    for (let paw = 0; paw < 2; paw++) {
      const from = restShoulder(paw, headAt(time));
      const far = Math.hypot(...pawAt(paw, time).wrist.map((v, i) => v - from[i]));
      if (far > found.far) found = { far, time, side: paw ? -1 : 1 };
    }
  }
  return found;
}
const BIG = biggestStep();

const SHOTS = {
  'biggest-step': { at: BIG.time, view: 'bear', look: { yaw: BIG.side * 40 * DEG, pitch: -35 * DEG } },
  'biggest-step-out': { at: BIG.time, view: 'bear', look: { yaw: -BIG.side * 40 * DEG, pitch: -35 * DEG } },
  'wake-1': { phase: 'waking', at: 1.05, view: 'bear' },
  'wake-2': { phase: 'bed', at: 2, view: 'bear' },
  stretch: { phase: 'stretch', at: 1.2, view: 'bear' },
  'stretch-peak': { phase: 'stretch', at: 1.55, view: 'bear' },
  'stretch-drag': { phase: 'stretch', at: 2.3, view: 'bear' },
  'cave-out': { at: at(3), view: 'bear' },
  'cave-back': { at: at(3), view: 'cave-back' },
  'cave-outside': { at: at(8), view: 'cave-outside' },
  'cave-side': { at: at(8), view: 'cave-side' },
  mouth: { at: at(5.8), view: 'mouth' },
  'way-1': { at: at(7), view: 'bear' },
  'way-2': { at: at(10), view: 'bear' },
  'way-3': { at: at(14), view: 'bear' },
  bark: { at: at(7.4), view: 'bark' },
  ground: { at: at(9), view: 'ground' },
  up: { at: at(9), view: 'up' },
  side: { at: at(9), view: 'side' },
  arrive: { at: at(17), view: 'bear' },
  ledge: { phase: 'fishing', at: 3, view: 'bear' },
  'ledge-left': { phase: 'fishing', at: 3, view: 'bear', look: { yaw: 40 * DEG } },
  'ledge-right': { phase: 'fishing', at: 3, view: 'bear', look: { yaw: -40 * DEG } },
  'ledge-down': { phase: 'fishing', at: 3, view: 'bear', look: { pitch: -23 * DEG } },
  'ledge-far': { phase: 'fishing', at: 3, view: 'bear', look: { pitch: 12 * DEG } },
  'falls-side': { phase: 'fishing', at: 3, view: 'falls-side' },
  'ledge-strip': { phase: 'fishing', at: 3, view: 'bear', frames: 6 },
  'ledge-half': { phase: 'fishing', at: 3, view: 'bear', frames: 2, step: 60 },
  'falls-strip': { phase: 'fishing', at: 3, view: 'falls-side', frames: 6 },
  'paw-close': { at: 6.5, view: 'close' },
  'paw-against': { at: 6.5, view: 'against' },
  'paw-claws': { at: 6.5, view: 'claws' },
  'paw-bare': { at: 6.5, view: 'bare-front', bare: true },
  'paw-side': { at: 6.5, view: 'side-paw' },
  strip: { at: at(9), view: 'bear', frames: 6 },
  // Moments of day 1, seed 1: a throw is at its top a second after it leaves.
  'fish-side': { phase: 'fishing', at: 16.22, view: 'fish-side' },
  'fish-front': { phase: 'fishing', at: 16.22, view: 'fish-front' },
  'fish-gold': { phase: 'fishing', at: 13.05, view: 'fish-side' },
  'silver-front': { phase: 'fishing', at: 8.34, view: 'fish-front' },
  'silver-side': { phase: 'fishing', at: 8.34, view: 'fish-side' },
  'fish-leave': { phase: 'fishing', at: 15.68, view: 'bear', look: { pitch: -10 * DEG } },
  leap: { phase: 'fishing', at: 16.2, view: 'bear' },
  'leap-strip': { phase: 'fishing', at: 15.85, view: 'bear', frames: 6, step: 12 },
  'fish-slide': { phase: 'fishing', at: 33.42, view: 'bear', look: { pitch: -18 * DEG } },
  slide: { phase: 'fishing', at: 33.42, view: 'bear', look: { pitch: -18 * DEG } },
  // Day 1, seed 1, because the stills need a fish in reach (16.1 s) and a moment with none (8 s).
  'catch-1': { phase: 'fishing', at: 16.1, view: 'bear', press: CAUGHT, steps: 7 },
  'catch-2': { phase: 'fishing', at: 16.1, view: 'bear', press: CAUGHT, steps: 13 },
  'catch-3': { phase: 'fishing', at: 16.1, view: 'bear', press: CAUGHT, steps: 37 },
  'catch-4': { phase: 'fishing', at: 16.1, view: 'bear', press: CAUGHT, steps: 56 },
  'catch-drops': { phase: 'fishing', at: 16.1, view: 'bear', press: CAUGHT, steps: 75 },
  miss: { phase: 'fishing', at: 8, view: 'bear', press: {}, steps: 41 },
  'catch-strip': { phase: 'fishing', at: 16.1, view: 'bear', press: CAUGHT, steps: [4, 9, 13, 30, 45, 56, 75, 100] },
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
const shots = Object.entries(SHOTS).filter(([name]) => !only || only.includes(name) || only.some((word) => word.endsWith('-') && name.startsWith(word)));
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
        b.runTo(want.phase ?? 'walk', want.phase ? want.at : want.at + want.late);
        b.view(want.view);
        b.input(want.press ?? want.look ?? {});
        b.bare(Boolean(want.bare));
        for (let i = 0; i < gather; i++) await b.byHand();
        if (want.press) {
          b.input({ ...want.press, chomp: true });
          return [];
        }
        const taken = [];
        for (let k = 0; k < (want.frames ?? 1); k++) {
          if (k) await b.byHand(want.step ?? 2);
          taken.push(document.querySelector('canvas').toDataURL('image/png'));
        }
        return taken;
      }, [{ ...shot, late: LATE }, GATHER]);
      for (const [k, data] of pictures.entries()) {
        const path = join(out, shot.frames ? `${name}-${k + 1}.png` : `${name}.png`);
        writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
        console.log(`  ${path}`);
      }
      if (!shot.press) continue;
      // The whole page and not the canvas alone, because ring, words and belly bar are HTML.
      const steps = [shot.steps].flat();
      let done = 0;
      for (const [k, to] of steps.entries()) {
        await page.evaluate(async (count) => {
          const b = window.__bear;
          for (let i = 0; i < count; i++) await b.byHand(1);
          // Gathered without steps, because TRAA needs a few pictures and the moment must not move.
          for (let i = 0; i < 6; i++) await b.byHand();
        }, to - done);
        done = to;
        const path = join(out, steps.length > 1 ? `${name}-${k + 1}.png` : `${name}.png`);
        await page.screenshot({ path });
        console.log(`  ${path}`);
      }
    }
    if (words.includes('--speed')) {
      for (const [name, phase, from] of [['the bed', 'bed', 1], ['way-2', 'walk', at(10) - 2 + LATE], ['the ledge', 'fishing', 1]]) {
        const ms = await page.evaluate(async ([phase, from]) => {
          const b = window.__bear;
          b.view('bear');
          b.bare(false);
          b.input({});
          b.runTo(phase, from);
          await b.speed(30);
          b.runTo(phase, from);
          return b.speed(phase === 'walk' ? 240 : 200);
        }, [phase, from]);
        console.log(`one picture at ${name}: ${ms.toFixed(2)} ms without a limit`);
      }
      const caught = await page.evaluate(async (press) => {
        const b = window.__bear;
        b.runTo('fishing', 16.1);
        b.input(press);
        await b.speed(10);
        b.runTo('fishing', 16.1);
        b.input({ ...press, chomp: true });
        return { ms: await b.speed(60), fish: b.state().caught };
      }, CAUGHT);
      console.log(`one picture during a catch: ${caught.ms.toFixed(2)} ms without a limit (${caught.fish} fish caught)`);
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
