import { cardLoad, withPage } from './chrome.mjs';

const speed = process.argv.includes('--speed');
const solverOnly = process.argv.includes('--solver');
const fallOnly = process.argv.includes('--fall');
const failed = [];
const report = (name, ok, words) => {
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}: ${words}`);
  if (!ok) failed.push(name);
};
const percent = (v) => `${(v * 100).toFixed(2)} %`;

async function checkSolver() {
  const problems = await withPage(async (page) => {
    const { lake, damX, damZ, dry } = await page.evaluate(() => window.__proof);
    report('still lake', lake.fastest < 0.001 && lake.off < 0.001, `fastest ${(lake.fastest * 1000).toFixed(4)} mm/s, level off by ${(lake.off * 1000).toFixed(4)} mm`);
    for (const [name, dam] of [['dam break along x', damX], ['dam break along z', damZ]]) {
      report(name, dam.level < 0.05 && dam.front < 0.05, `level off by ${percent(dam.level)}, front at ${dam.at.toFixed(1)} m, exact ${dam.exactFront.toFixed(1)} m (${percent(dam.front)})`);
    }
    report('dam onto dry ground', dry.lowest >= 0 && Math.abs(dry.kept - 1) < 0.01, `lowest depth ${dry.lowest.toFixed(4)} m, water kept ${percent(dry.kept)}`);
  }, { path: '/proof.html', ready: () => Boolean(window.__proof) });
  report('solver page console', !problems.length, problems.length ? problems.slice(0, 3).join(' | ') : 'no errors');
}

async function checkEvent() {
  const problems = await withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const t = window.__tsunami;
      const digest = async () => {
        const out = {};
        for (const [name, bytes] of Object.entries(await t.buffers())) {
          const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          out[name] = [...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
        }
        return out;
      };
      const unlike = (a, b) => Object.keys(a).filter((name) => a[name] !== b[name]);
      t.pause();
      t.restart();
      const first = await digest();
      const seen = [];
      const began = performance.now();
      const road = [];
      for (let time = 1; time <= 170; time++) {
        await t.runTo(time);
        road.push([time, await t.roadDepth()]);
        if (time % 5) continue;
        seen.push({ time, ...(await t.measure()), drawn: await t.drawn() });
        if (time === 60) {
          const before = await digest();
          t.view('street');
          const from = performance.now();
          while (performance.now() - from < 3000) {
            t.fly(0.05);
            await new Promise((done) => requestAnimationFrame(done));
          }
          seen.paused = unlike(before, await digest());
        }
      }
      const took = (performance.now() - began) / 1000;
      t.restart();
      return { seen, road, paused: seen.paused, restarted: unlike(first, await digest()), took };
    });
    const lowest = Math.min(...result.seen.map((s) => s.lowest));
    const broken = result.seen.reduce((sum, s) => sum + s.broken, 0);
    const [deepestAt, deepest] = result.road.reduce((a, b) => (b[1] > a[1] ? b : a));
    const most = (key) => result.seen.reduce((a, b) => (b.drawn[key] > a.drawn[key] ? b : a));
    const [rise, stand] = [most('rise'), most('stand')];
    const worst = Math.max(...result.seen.map((s) => Math.abs(s.balance)));
    for (const s of result.seen) if (s.time % 10 === 0) console.log(`  t ${s.time}: road ${s.road.toFixed(2)} m, waterline ${s.shore.toFixed(0)} m, front ${s.front.toFixed(0)} m, fastest ${s.fastest.toFixed(1)} m/s, balance ${percent(s.balance)}`);
    report('depth never negative', lowest >= 0, `lowest ${lowest}`);
    report('all numbers finite', broken === 0, `${broken} cells that are not numbers over the whole event`);
    report('water balance', worst < 0.01, `worst ${percent(worst)} of the water inside`);
    report('flood depth on the shore road', deepest >= 4 && deepest <= 8, `mean along the road at its highest ${deepest.toFixed(2)} m at ${deepestAt} s, read every second (4 to 8 wanted)`);
    report('drawn water over the solver', rise.drawn.rise <= 1.2, `at most ${rise.drawn.rise.toFixed(2)} m higher, at ${rise.drawn.riseAt?.join(', ')} after ${rise.time} s (1.2 allowed; if more, lower RISE in shape.js)`);
    report('no water standing up at walls', stand.drawn.stand <= 1.2, `at most ${stand.drawn.stand.toFixed(2)} m over the water around it, at ${stand.drawn.standAt?.join(', ')} after ${stand.time} s (1.2 allowed; if more, lower STAND_UP in drawn.js)`);
    const same = (names) => (names.length ? `changed: ${names.join(', ')}` : 'solver, dressing textures and spray are equal bit for bit');
    report('pause', !result.paused.length, `${same(result.paused)} after 3 s of flying around while paused`);
    report('restart', !result.restarted.length, `${same(result.restarted)} after a restart, against the first start`);
    console.log(`  whole event in ${result.took.toFixed(0)} s`);
  }, { ready: () => window.__tsunami?.ready });
  report('console', !problems.length, problems.length ? problems.slice(0, 3).join(' | ') : 'no errors');
}

async function checkFall() {
  const problems = await withPage(async (page) => {
    const got = await page.evaluate(async () => {
      const t = window.__tsunami;
      const digest = async () => {
        const out = {};
        for (const [name, bytes] of Object.entries(await t.buffers())) out[name] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].join();
        return out;
      };
      t.pause();
      t.restart();
      const first = await digest();
      const house = t.buildings.find((b) => b.detailed && b.family === 'house' && b.x0 < 90) ?? t.buildings.find((b) => b.detailed && b.family !== 'kiosk');
      // Before the flood comes, because its own damage opens the ground floor and the house is then no wall any more.
      await t.runTo(46);
      const before = await t.sim.over(house.id);
      t.sim.dropBuilding(house.id);
      await t.runTo(46.5);
      const middle = await t.sim.over(house.id);
      await t.runTo(66);
      const after = await t.sim.over(house.id);
      const all = await t.measure();
      t.restart();
      const second = await digest();
      const back = await t.sim.over(house.id);
      return { house: { id: house.id, family: house.family, ground: house.ground, height: house.height }, before, middle, after, back, all, unlike: Object.keys(first).filter((name) => first[name] !== second[name]) };
    });
    const { house, before, middle, after, back, all } = got;
    const wanted = house.ground + 1.1;
    report('building falls in about a second', middle.ground[1] < before.ground[1] - 0.5 && middle.ground[1] > wanted + 0.5, `${house.family} ${house.id}: ground ${before.ground[1].toFixed(2)} m, ${middle.ground[1].toFixed(2)} m after half a second, ${after.ground[1].toFixed(2)} m at the end (${wanted.toFixed(2)} wanted)`);
    report('water runs over the rubble', Math.abs(after.ground[0] - wanted) < 0.001 && after.solid === 0 && after.wet === after.cells && after.depth > 0.5, `${after.wet} of ${after.cells} cells wet, ${after.depth.toFixed(2)} m deep, level ${after.level.toFixed(2)} m, beside it ${after.beside.toFixed(2)} m, fastest ${after.speed.toFixed(1)} m/s`);
    report('water stays sound after a fall', all.broken === 0 && all.lowest >= 0 && Math.abs(all.balance) < 0.01, `${all.broken} cells that are not numbers, lowest depth ${all.lowest}, balance ${percent(all.balance)}`);
    report('restart after a fall', !got.unlike.length && back.solid === back.cells && back.ground[0] === before.ground[0], got.unlike.length ? `changed: ${got.unlike.join(', ')}` : 'solver, ground, walls, dressing textures and spray are equal bit for bit');
  }, { ready: () => window.__tsunami?.ready });
  report('console after a fall', !problems.length, problems.length ? problems.slice(0, 3).join(' | ') : 'no errors');
}

async function checkSpeed() {
  console.log(`graphics card before the run: ${cardLoad()}`);
  for (const view of ['beach', 'street', 'above']) {
    await withPage(async (page) => {
      const spent = await page.evaluate(async (name) => {
        const t = window.__tsunami;
        t.view(name);
        t.restart();
        t.play();
        const frames = [];
        let last = performance.now();
        const parts = {};
        while (t.time < 100) {
          await new Promise((done) => requestAnimationFrame(done));
          const now = performance.now();
          frames.push([t.time, now - last]);
          last = now;
        }
        return { frames: frames.slice(20), parts, scale: t.stats().scale };
      }, view);
      const all = spent.frames.map(([, ms]) => ms).sort((a, b) => a - b);
      const mean = all.reduce((a, b) => a + b, 0) / all.length;
      const late = all[Math.floor(all.length * 0.99)];
      const part = (from, to) => {
        const some = spent.frames.filter(([time]) => time >= from && time < to).map(([, ms]) => ms);
        return (some.length * 1000) / some.reduce((a, b) => a + b, 0);
      };
      report(`speed at ${view}`, 1000 / mean >= 60 && late < 22, `${(1000 / mean).toFixed(1)} a second on average (calm ${part(0, 20).toFixed(0)}, wave ${part(30, 50).toFixed(0)}, flood ${part(55, 100).toFixed(0)}), 99 % under ${late.toFixed(1)} ms, picture scale ${spent.scale}`);
    }, { ready: () => window.__tsunami?.ready, flags: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
  }
  console.log(`graphics card after the run: ${cardLoad()}`);
}

try {
  if (speed) await checkSpeed();
  else if (fallOnly) await checkFall();
  else {
    await checkSolver();
    if (!solverOnly) {
      await checkFall();
      await checkEvent();
    }
  }
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
if (failed.length) {
  console.error(`${failed.length} check(s) failed: ${failed.join(', ')}`);
  process.exit(1);
}
