import { PHASES } from '../src/day/numbers.js';
import { cardLoad, withPage } from './chrome.mjs';

const SIZE = { width: 1920, height: 1080 };
const short = process.argv.includes('--short');
const LEAST = short ? 5 : 10;
const fromFishing = short || process.argv.includes('--from=fishing');
const problems = [];
const check = (good, text, fix) => {
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
  if (!good) problems.push(`${text}. ${fix}`);
};

function steer() {
  const s = window.__bear.state();
  const out = { phase: s.phase, day: s.day, doing: s.doing, caught: s.caught, time: s.time };
  if (s.phase !== 'fishing') return out;
  const REACH = 1.9;
  const far = (p) => Math.hypot(...p);
  const soon = (thing) => thing.place.map((v, i) => v + thing.direction[i] * thing.speed * 0.17);
  const found = s.things.filter((one) => (one.kind === 'salmon' || one.kind === 'golden') && !one.sliding && s.time - one.startTime > 0.25
    && !(one.direction[1] < 0 && far(one.place) > REACH)).sort((a, b) => a.startTime - b.startTime)
    .map((thing) => ({ thing, at: window.__bear.onScreen(thing.place) })).find(({ at }) => at && Math.abs(at.x) < 0.95 && Math.abs(at.y) < 0.95);
  if (!found) return out;
  const { thing, at } = found;
  out.x = ((at.x + 1) / 2) * innerWidth;
  out.y = ((1 - at.y) / 2) * innerHeight;
  out.bite = s.doing === 'free' && far(soon(thing)) < REACH - 0.08;
  return out;
}

const share = (list, part) => list.toSorted((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * part))] ?? 0;

try {
  console.log(`before: ${cardLoad()}`);
  const said = await withPage(async (page) => {
    const wait = (ms) => page.waitForTimeout(ms);
    const now = () => page.evaluate(() => window.__bear.state());
    await page.evaluate((jump) => {
      const b = window.__bear;
      b.runTo(jump ? 'fishing' : 'waking', 0);
      b.view('bear');
      const pictures = [];
      window.__pictures = pictures;
      window.__built = [];
      const { device } = b.renderer.backend;
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createShaderModule', 'createTexture']) {
        const real = device[name].bind(device);
        device[name] = (what) => {
          const from = performance.now();
          const made = real(what);
          window.__built.push({ name, label: what.label ?? '', time: b.state().time, ms: performance.now() - from });
          return made;
        };
      }
      let last = performance.now();
      const note = (at) => {
        const s = b.state();
        pictures.push({ ms: at - last, phase: s.phase, caught: s.caught, time: s.time, day: s.day });
        last = at;
        requestAnimationFrame(note);
      };
      requestAnimationFrame((at) => { last = at; requestAnimationFrame(note); });
      b.play();
    }, fromFishing);

    const early = await page.evaluate(() => {
      const first = window.__bear.marks.picture;
      return performance.getEntriesByType('resource').filter((one) => one.name.includes('.mp3') && one.startTime < first).length;
    });
    check(early === 0, `${early} sound files fetched before the first picture`, 'Call sound.load() at the end of start() in src/main.js.');
    // A key with nothing to do: Playwright's own calls may count as a press, and then an M here would switch the sound off.
    await page.keyboard.press('KeyQ');
    await page.waitForFunction(() => window.__bear.sound.mixer);
    await page.evaluate(() => {
      const b = window.__bear;
      const ear = b.sound.context.createAnalyser();
      ear.fftSize = 32768;
      b.sound.mixer.output.connect(ear);
      const wave = new Float32Array(ear.fftSize);
      const heard = {};
      window.__heard = heard;
      window.__listen = () => {
        ear.getFloatTimeDomainData(wave);
        let power = 0;
        let peak = 0;
        for (const value of wave) {
          power += value * value;
          peak = Math.max(peak, Math.abs(value));
        }
        return { power: power / wave.length, peak };
      };
      // Shorter than the analyser's own window, so that no peak falls between two looks.
      setInterval(() => {
        const { phase, paused } = b.state();
        if (paused) return;
        const { power, peak } = window.__listen();
        const of = (heard[phase] ??= { power: 0, peak: 0, looks: 0 });
        of.power += power;
        of.peak = Math.max(of.peak, peak);
        of.looks++;
      }, 200);
    });

    if (!fromFishing) {
      await page.waitForFunction(() => window.__bear.state().phase === 'bed');
      await wait(700);
      await page.keyboard.press('Space');
      await wait(300);
      check((await now()).phase === 'stretch', 'Space gets the bear up', 'Look at src/ui/keys.js.');
    }
    await page.keyboard.press('KeyP');
    await wait(150);
    const held = (await now()).time;
    await wait(500);
    check((await now()).time === held, 'P holds the day', 'Look at clock.paused in src/play/clock.js.');
    check(await page.evaluate(() => window.__bear.sound.context.state === 'suspended'), 'P holds the sound', 'Look at audible in src/sound/sound.js.');
    await page.keyboard.press('KeyP');

    const seen = new Set();
    let most = 0;
    let bites = 0;
    let first = null;
    const until = Date.now() + 110000;
    while (Date.now() < until) {
      const s = await page.evaluate(steer);
      seen.add(s.phase);
      if (s.day > 1) break;
      most = Math.max(most, s.caught);
      if (short && most >= LEAST) break;
      if (s.caught && !first) first = s.time;
      if (s.x !== undefined) await page.mouse.move(Math.max(1, Math.min(SIZE.width - 2, s.x)), Math.max(1, Math.min(SIZE.height - 2, s.y)));
      if (s.bite) {
        bites++;
        if (bites % 3 === 0) await page.keyboard.press('Space');
        else {
          await page.mouse.down();
          await page.mouse.up();
        }
        await wait(60);
      } else await wait(8);
    }
    const end = await now();
    check(most >= LEAST, `${most} fish caught with ${bites} bites by mouse and Space`, `At least ${LEAST} are wanted: compare rayOf in src/play/view.js with chosenOf in src/day/day.js.`);
    if (!short) {
      const evening = ['sunset', 'home', 'asleep'].filter((phase) => !seen.has(phase));
      check(evening.length === 0, evening.length ? `never saw ${evening.join(', ')}` : 'sunset, the way home and sleep were seen', 'Look at LENGTHS in src/day/numbers.js and poseAt in src/play/pose.js.');
      check(end.day === 2, `day ${end.day} came after ${[...seen].join(', ')}`, 'Look at endless in src/play/clock.js.');
    }

    const pictures = await page.evaluate(() => window.__pictures);
    const heard = await page.evaluate(() => window.__heard);
    const db = (x) => (20 * Math.log10(x + 1e-9)).toFixed(1);
    for (const [phase, of] of Object.entries(heard)) {
      const level = Number(db(Math.sqrt(of.power / of.looks)));
      const peak = Number(db(of.peak));
      check(level > -45 && level < -12 && peak < -1, `sound in ${phase}: ${level} dBFS, peak ${peak}`, 'Wanted: between -45 and -12, peaks under -1. Change MOST in src/sound/levels.js, or the gains of the cues there.');
    }
    const unheard = PHASES.filter((phase) => phase !== 'card' && !heard[phase]);
    if (!fromFishing) check(unheard.length === 0, unheard.length ? `no sound was measured in ${unheard.join(', ')}` : 'sound was measured in every phase', 'Look at src/sound/sound.js.');
    await page.keyboard.press('KeyM');
    await wait(1000);
    const off = await page.evaluate(() => ({ state: window.__bear.sound.state, context: window.__bear.sound.context.state }));
    await page.keyboard.press('KeyM');
    await wait(1000);
    const again = await page.evaluate(() => ({ state: window.__bear.sound.state, peak: window.__listen().peak }));
    check(off.state === 'off' && off.context === 'suspended' && again.state === 'on' && again.peak > 0.001, 'M switches the sound off and on', 'Look at toggle in src/sound/sound.js.');
    const all = pictures.filter((p) => p.day === 1);
    const ms = all.map((p) => p.ms);
    const catching = all.filter((p) => first !== null && p.time > first - 0.2 && p.time < first + 1.2);
    const worst = all.reduce((a, b) => (b.ms > a.ms ? b : a));
    console.log(`pictures: ${all.length}, usual ${share(ms, 0.5).toFixed(1)} ms, 99 of 100 under ${share(ms, 0.99).toFixed(1)} ms, over 25 ms ${ms.filter((m) => m > 25).length}`);
    console.log(`longest: ${worst.ms.toFixed(1)} ms in ${worst.phase} at ${worst.time.toFixed(1)} s`);
    console.log(`longest round the first catch: ${Math.max(0, ...catching.map((p) => p.ms)).toFixed(1)} ms of ${catching.length} pictures`);
    const built = await page.evaluate(() => window.__built);
    for (const p of all.filter((one) => one.ms > 30)) {
      const near = built.filter((one) => Math.abs(one.time - p.time) < 0.1);
      const names = [...new Set(near.map((one) => `${one.name.replace('create', '')} ${one.label}`))].slice(0, 5).join(', ');
      console.log(`  ${p.ms.toFixed(0)} ms at ${p.time.toFixed(2)} s in ${p.phase}${names ? `, built then: ${names}` : ''}`);
    }
    for (const one of built.filter((one) => /Pipeline/.test(one.name))) console.log(`  ${one.name.replace('create', '')} ${one.label} at ${one.time.toFixed(2)} s`);
    check(!built.some((one) => /Pipeline/.test(one.name)), `${built.filter((one) => /Pipeline/.test(one.name)).length} shaders built while playing`, 'Draw them once while loading: see warm in src/fish/school.js and the end of start() in src/main.js.');
    console.log(`picture scale at the end: ${(await page.evaluate(() => window.__bear.stats())).scale}`);
  }, { size: SIZE, ready: () => window.__bear?.ready });
  check(said.length === 0, 'nothing in the console, no address outside', [...new Set(said)].slice(0, 6).join('\n'));

  const locked = await withPage(async (page, _, game) => {
    check((await game.content()).includes('three.js authors'), 'the built page holds the licence of three.js', 'Look at notice in vite.config.js.');
    check(await game.evaluate(() => origin === 'null'), 'the frame is locked', 'Look at framed in scripts/chrome.mjs.');
    await game.waitForFunction(() => window.__bear.state().phase === 'bed');
    await page.mouse.click(SIZE.width / 2, SIZE.height / 2);
    await page.waitForTimeout(300);
    check(await game.evaluate(() => window.__bear.state().phase === 'stretch'), 'a click gets the bear up in a locked frame', 'Look at src/ui/keys.js.');
    await game.waitForFunction(() => window.__bear.sound.mixer);
    check(await game.evaluate(() => window.__bear.sound.context.state === 'running'), 'the sound begins in a locked frame', 'Look at begin in src/sound/sound.js.');
  }, { size: SIZE, ready: () => window.__bear?.ready, framed: true });
  check(locked.length === 0, 'nothing in the console in a locked frame', [...new Set(locked)].slice(0, 6).join('\n'));
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
if (problems.length) {
  console.error(`\n${problems.join('\n')}`);
  process.exitCode = 1;
}
