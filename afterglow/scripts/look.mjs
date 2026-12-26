import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { cardLoad, requireCard, SIZE, withBrowser } from './chrome.mjs';
import { fullestStep, shortestWin, quickLoss } from './fights.mjs';
import { GAME } from './serve-frame.mjs';
import { sixteenTrails, trail } from '../src/picture/scenes.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';

const folder = process.argv[2];
if (!folder) throw new Error('Say where the pictures go: npm run look -- <folder outside the project>.');
const out = resolve(folder);
await mkdir(out, { recursive: true });

const win = shortestWin();
const loss = quickLoss();

function afterFall(inputs, count, later) {
  const fight = createFight(FIRST_TRAIN);
  let falls = 0;
  for (let i = 0; i < inputs.length; i++) {
    falls += fight.step(inputs[i]).filter((event) => event.type === 'fall').length;
    if (falls >= count) return i + later;
  }
  return inputs.length;
}

function facingFall(inputs, step) {
  const fight = createFight(FIRST_TRAIN);
  let fallen = null;
  for (let i = 0; i < step && i < inputs.length; i++) for (const event of fight.step(inputs[i])) if (event.type === 'fall') fallen = fight.bots[event.bot];
  return { yaw: Math.atan2(-(fallen.x - fight.player.x), -(fallen.z - fight.player.z)), pitch: -0.12 };
}

const bot3 = {
  time: 20,
  x: -1,
  z: 4.4,
  yaw: 0.12,
  pitch: -0.14,
  bots: [{ x: -1.4, z: 1.4, facing: Math.PI }],
  events: [
    ...trail(1, 'player', [-3.2, 1.5, 4.6], [0.6, 1.2, -5.9], 20, 0.12),
    ...trail(2, 'bot', [5.5, 1.3, 0.2], [-7.9, 1.5, 0.6], 20, 0.25),
  ],
};
const pillar = {
  time: 20,
  x: -6.6,
  z: 1.8,
  yaw: -0.62,
  pitch: -0.22,
  bots: [],
  events: trail(1, 'bot', [-4.2, 1.1, -5.8], [-4.2, 1.1, -3.1], 20, 0.02, true),
};

await withBrowser(async ({ open, problems }) => {
  const fresh = async () => {
    const page = await open(`${GAME}#check`);
    await page.waitForTimeout(900);
    return page;
  };
  const shot = async (page, name) => {
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log(join(out, `${name}.png`));
  };

  let page = await fresh();
  await shot(page, '1-start');
  await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
  await page.waitForTimeout(700);
  await shot(page, '2-first-bullet');
  console.log(`card: ${await requireCard(page)}, load: ${cardLoad()}`);

  const moment = async (name, inputs, step, view) => {
    await page.evaluate(([i, s, v]) => window.__afterglow.moment(i, s, v), [inputs.slice(0, step), step, view ?? {}]);
    await page.waitForTimeout(100);
    await shot(page, name);
  };
  const stage = async (name, scene, options) => {
    await page.evaluate(([s, o]) => window.__afterglow.stage(s, o), [scene, options ?? {}]);
    await page.waitForTimeout(100);
    await shot(page, name);
  };
  await moment('3-room-full', win.inputs, fullestStep(win.inputs));
  await stage('3b-sixteen-trails', sixteenTrails());
  await stage('4-bot-3m', bot3);
  const fallen = afterFall(win.inputs, 2, 14);
  await moment('5-hit', win.inputs, fallen, facingFall(win.inputs, fallen));
  const later = afterFall(win.inputs, 2, 70);
  await moment('5b-embers-sinking', win.inputs, later, facingFall(win.inputs, later));
  await moment('6-being-hit', loss.inputs, loss.inputs.length, { cold: 1, mode: 'dead' });
  await stage('8-pillar-shadow', pillar);
  await page.context().close();

  page = await fresh();
  await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
  await page.evaluate((inputs) => window.__afterglow.play(inputs), win.inputs);
  await page.waitForFunction(() => window.__afterglow.state().mode === 'replay', null, { timeout: (win.real + 30) * 1000 });
  await page.waitForTimeout(win.time * 450);
  await shot(page, '7-replay');

  if (problems.length) console.log(`console said:\n${[...new Set(problems)].join('\n')}`);
});
