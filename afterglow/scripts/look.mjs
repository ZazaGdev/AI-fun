import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { cardLoad, requireCard, SIZE, withBrowser } from './chrome.mjs';
import { findLibraryMoments } from './moments-library.mjs';
import { findMoments } from './moments.mjs';
import { GAME } from './serve-frame.mjs';

const usage = 'npm run look -- <folder outside the project> [--level=2] [--only=name,name]';
const second = process.argv.includes('--level=2');
const folder = process.argv.slice(2).find((word) => !word.startsWith('--'));
if (!folder) throw new Error(`Say where the pictures go: ${usage}.`);
const only = process.argv.find((word) => word.startsWith('--only='))?.slice(7).split(',');
const out = resolve(folder);
await mkdir(out, { recursive: true });

const { stills, strips, bench } = second ? findLibraryMoments() : findMoments();
const known = [...Object.keys(stills), ...Object.keys(strips), 'bench'];
const unknown = only?.filter((name) => !known.includes(name)) ?? [];
if (unknown.length) throw new Error(`No picture called ${unknown.join(', ')}. The names are ${known.join(', ')}.`);
const wanted = (name) => !only || only.includes(name);

await withBrowser(async ({ open, problems }) => {
  const page = await open(`${GAME}#check${second ? '&2' : ''}`);
  await page.waitForFunction(() => window.__afterglow);
  console.log(`card: ${await requireCard(page)}, load: ${cardLoad()}`);
  const sheets = await page.context().newPage();

  const take = async (moment) => {
    if (moment.replay) await page.evaluate(([inputs, clock, mode]) => window.__afterglow.replayed(inputs, clock, mode), [moment.inputs, moment.clock, moment.mode ?? 'replay']);
    else await page.evaluate(([inputs, step, view]) => window.__afterglow.moment(inputs, step, view), [moment.inputs.slice(0, moment.step), moment.step, moment.view]);
    await page.waitForTimeout(80);
    return page.screenshot();
  };

  const sheet = async (name, pictures, columns, wide) => {
    const high = Math.round((wide * SIZE.height) / SIZE.width);
    await sheets.setViewportSize({ width: columns * wide, height: Math.ceil(pictures.length / columns) * high });
    const cells = pictures.map(([label, png]) => `<figure><img src="data:image/png;base64,${png.toString('base64')}"><figcaption>${label}</figcaption></figure>`);
    await sheets.setContent(`<!doctype html><style>body{margin:0;display:grid;grid-template-columns:repeat(${columns},${wide}px);background:#000}figure{margin:0;position:relative;height:${high}px}img{width:${wide}px;height:${high}px;display:block}figcaption{position:absolute;left:4px;top:4px;padding:1px 6px;background:#000;color:#fff;font:14px monospace}</style>${cells.join('')}`);
    await sheets.screenshot({ path: join(out, `${name}.png`) });
    console.log(join(out, `${name}.png`));
  };

  const taken = [];
  for (const [name, moment] of Object.entries(stills)) {
    if (!wanted(name)) continue;
    const png = await take(moment);
    await writeFile(join(out, `${name}.png`), png);
    taken.push([name, png]);
  }
  if (taken.length) await sheet('sheet', taken, Math.min(3, taken.length), 640);

  for (const [name, moments] of Object.entries(strips)) {
    if (!wanted(name)) continue;
    const frames = [];
    for (const [i, moment] of moments.entries()) frames.push([`${name} ${i + 1}`, await take(moment)]);
    await sheet(name, frames, 2, 960);
  }

  if (wanted('bench')) {
    for (const { name, inputs, step, view } of bench) {
      const found = await page.evaluate(([i, s, v]) => window.__afterglow.bench(i, s, v, 200), [inputs, step, view]);
      const sorted = [...found.times].sort((a, b) => a - b);
      const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))].toFixed(2);
      console.log(`${name}: ${at(0.5)} ms median, ${at(0.99)} ms at the 99th, ${found.calls} draw calls, ${found.triangles} triangles drawn, place ${found.place}; load ${cardLoad()}`);
    }
  }

  console.log(`built behind the page or at the start, ms: ${JSON.stringify(await page.evaluate(() => window.__afterglow.state().builds))}`);
  console.log(problems.length ? `console said:\n${[...new Set(problems)].join('\n')}` : 'console: clean');
});
