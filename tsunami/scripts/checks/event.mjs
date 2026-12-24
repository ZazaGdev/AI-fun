import { withPage } from '../chrome.mjs';
import { clean, limit, percent, report } from './report.mjs';

const ready = () => window.__tsunami?.ready;

export async function checkEvent() {
  const problems = await withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const t = window.__tsunami;
      t.pause();
      t.restart();
      const began = performance.now();
      const seen = [];
      const road = [];
      const bodies = [];
      const hanging = [];
      const drawn = [];
      const eye = { x: 117.5, z: 1.5, past: -99, early: null, covered: false };
      const curl = { inside: 0, air: 0 };
      const hut = { young: 0, fell: null };
      const marks = [];
      const cars = { seen: 0, over: 0, worst: '' };
      const floating = [];
      for (let time = 1; time <= 210; time++) {
        await t.runTo(time);
        if (time % 5 === 0 && time >= 50) {
          const before = t.hanging();
          // At every step, because a thing that rides on a floating tree bounces and touches it for moments only.
          const always = new Set(before.map((one) => one.id));
          for (let k = 1; k <= 6; k++) {
            await t.runTo(time + k / 60);
            const now = new Set(t.hanging().map((one) => one.id));
            for (const id of always) if (!now.has(id)) always.delete(id);
          }
          // Thrown off a wave it falls, and gravity then takes 0.98 m/s off its rise in this tenth of a second. What hangs keeps its speed.
          for (const { id, text, rising } of t.hanging()) {
            const was = before.find((one) => one.id === id);
            if (always.has(id) && !(was.rising - rising > 0.5)) hanging.push(`${time} s: ${text}`);
          }
        }
        road.push([time, await t.roadDepth()]);
        const { bodies: many, awake, broken, lost } = t.damage.report();
        bodies.push({ time, many, awake, broken, lost: lost.slice(0, 5) });
        if (time > 46 && time <= 60) for (const { kind, wet, turn, at } of t.damage.bodies.list) {
          if (kind !== 'car' || !(wet > 0.03)) continue;
          const tilt = Math.acos(Math.max(-1, 1 - 2 * (turn[0] ** 2 + turn[2] ** 2))) * 57.3;
          cars.seen++;
          if (tilt > 60) { cars.over++; cars.worst = `one at ${at.map((n) => n.toFixed(1))} leans by ${tilt.toFixed(0)} degrees after ${time} s`; }
        }
        if (time >= 46 && time <= 60) floating.push({ time, ...(await t.rubbishOver()) });
        if (time === 60 || time === 79 || time === 150) marks.push({ time, ...(await t.markSteps()) });
        if (time === 47) {
          const drops = await t.fromWalls();
          for (let k = 0; k < drops.length; k += 4) if (drops[k + 3] > 0.8 && Math.abs(drops[k] - 40) < 6 && Math.abs(drops[k + 2] + 14.5) < 6) hut.young++;
          hut.fell = t.damage.log.find((l) => l.family === 'kiosk' && Math.abs(l.at[0] - 40) < 6 && Math.abs(l.at[1] + 14.5) < 6)?.time ?? null;
        }
        if (time % 5 === 0) seen.push({ time, ...(await t.measure()) });
        // Every second while the wave comes in and is thrown back, because the drawn water stands highest for moments only.
        if (time % 5 === 0 || (time >= 34 && time <= 75)) drawn.push({ time, ...(await t.drawn()) });
        if (time === 38) {
          await t.runTo(38.2);
          for (let x = -134; x <= -127; x += 0.25) {
            const wet = [];
            for (const y of [1, -1]) {
              t.view({ from: [x, y, 0.25], to: [x + 10, y, 0.25], fov: 60 });
              await t.byHand(0);
              wet.push(await t.covered());
            }
            if (wet[1]) curl.inside++;
            if (wet[0] && !wet[1]) curl.air++;
          }
          t.view('beach');
        }
        if (time === 49) {
          t.view({ from: [eye.x, t.groundAt(eye.x, eye.z) + 1.6, eye.z], to: [eye.x - 20, 5, 0], fov: 60 });
          while (t.time < 49.9 && !(eye.past > 1.5)) {
            await t.byHand(1, 0);
            eye.past = (await t.drawn.frontIn(eye.z, eye.x - 30, t.groundAt))[3].edge - eye.x;
            const covered = await t.covered();
            if (covered && eye.early === null) eye.early = eye.past;
            eye.covered = covered;
          }
          t.view('beach');
        }
      }
      return { seen, drawn, cars, floating, eye, curl, hut, marks, road, bodies, log: t.damage.log, hanging, fates: t.damage.report().fates, strain: t.damage.report().strain, took: (performance.now() - began) / 1000 };
    });
    const { seen, drawn, road, bodies, log, hanging, marks } = result;
    const lowest = Math.min(...seen.map((s) => s.lowest));
    const broken = seen.reduce((sum, s) => sum + s.broken, 0) + bodies.reduce((sum, s) => sum + s.broken, 0);
    const [deepestAt, deepest] = road.reduce((a, b) => (b[1] > a[1] ? b : a));
    const most = (list, value) => list.reduce((a, b) => (value(b) > value(a) ? b : a));
    const [rise, stand] = [most(drawn, (d) => d.rise), most(drawn, (d) => d.stand)];
    const worst = Math.max(...seen.map((s) => Math.abs(s.balance)));
    for (const s of seen) if (s.time % 15 === 0) console.log(`  t ${s.time}: road ${s.road.toFixed(2)} m, waterline ${s.shore.toFixed(0)} m, front ${s.front.toFixed(0)} m, fastest ${s.fastest.toFixed(1)} m/s, balance ${percent(s.balance)}, bodies ${bodies[s.time - 1].many} (${bodies[s.time - 1].awake} awake)`);
    report('depth never negative', lowest >= 0, `lowest ${lowest}`);
    report('all numbers finite', broken === 0, `${broken} cells or bodies that are not numbers over the whole event`);
    report('water balance', worst < 0.01, `worst ${percent(worst)} of the water inside`);
    report('flood depth on the shore road', deepest >= 4 && deepest <= 8, `mean along the road at its highest ${deepest.toFixed(2)} m at ${deepestAt} s, read every second (4 to 8 wanted; change SEA_KEYS in script.js)`);
    console.log(`  shore road after the drain: ${road.at(-1)[1].toFixed(2)} m at ${road.at(-1)[0]} s; over 4 m for ${road.filter(([, d]) => d > 4).length} s, over 2 m for ${road.filter(([, d]) => d > 2).length} s`);
    report('drawn water over the solver', rise.rise <= 1.2, `at most ${rise.rise.toFixed(2)} m higher, at ${rise.riseAt?.join(', ')} after ${rise.time} s (1.2 allowed; if more, lower RISE in shape.js)`);
    report('no water standing up at walls', stand.stand <= 1.2, `at most ${stand.stand.toFixed(2)} m over the water around it, at ${stand.standAt?.join(', ')} after ${stand.time} s (1.2 allowed; if more, lower STAND_UP in drawn.js)`);
    const step = most(drawn, (d) => d.line);
    report('no line over the sea wall', step.line <= 0.45, `one metre further in over the edge of the promenade the drawn water stands at most ${step.line.toFixed(2)} m higher, mean along the shore after ${step.time} s (0.45 allowed; it was a straight line across the flood at 0.6 to 0.9 m; if more, look at bank in drawn.js)`);
    console.log(`  water steeper than 2.5 m in 4 m, away from houses, its longest run, at the sea wall, and blocks on roofs: ${drawn.filter((d) => d.time >= 48 && d.time <= 130).map(({ time, walls, blocks }) => `${time} s ${walls.area.toFixed(0)} m2, ${walls.long.toFixed(0)} m, ${walls.bank.toFixed(0)} m2, ${blocks.toFixed(0)} m2`).join('; ')}`);
    const [hit, flood] = [drawn.filter((d) => d.time >= 50 && d.time < 55), drawn.filter((d) => d.time >= 55)];
    const tumble = 'if more, look at REACH and share in src/water/roller.js';
    const steepest = (list) => most(list, (d) => d.walls.area);
    const place = ({ time, walls }) => `after ${time} s, the highest ${walls.high.toFixed(1)} m at ${walls.wallAt?.join(', ') ?? 'no place'}`;
    limit('no wall of water at the hit', { now: steepest(hit).walls.area, allowed: 1200, broken: 1953, unit: 'm2' }, `of drawn water rise over 2.5 m in 4 m over open ground from 50 to 54 s, ${place(steepest(hit))}; ${tumble}`);
    limit('no wall of water in the flood', { now: steepest(flood).walls.area, allowed: 400, broken: 2508, unit: 'm2' }, `of it from 55 s on, ${place(steepest(flood))}; ${tumble}`);
    const longest = (list) => most(list, (d) => d.walls.long);
    limit('no long wall of water at the hit', { now: longest(hit).walls.long, allowed: 75, broken: 108, unit: 'm' }, `in one unbroken run from 50 to 54 s, after ${longest(hit).time} s; ${tumble}`);
    limit('no long wall of water in the flood', { now: longest(flood).walls.long, allowed: 40, broken: 227, unit: 'm' }, `in one unbroken run from 55 s on, after ${longest(flood).time} s; ${tumble}`);
    const bank = most([...hit, ...flood], (d) => d.walls.bank);
    limit('water falls over the sea wall', { now: bank.walls.bank, allowed: 300, broken: 707, unit: 'm2' }, `within 10 m of the sea wall rise over 2.5 m in 4 m from 50 s on, after ${bank.time} s; ${tumble}`);
    const block = most([...hit, ...flood], (d) => d.blocks);
    limit('no block of water on a roof', { now: block.blocks, allowed: 40, broken: 143, unit: 'm2' }, `of water on roofs end upright, over 1.2 m within 1 m, from 50 s on, after ${block.time} s; if more, look at UNDER_ROOF and lapping water in showFlow in src/water/drawn.js`);
    const marked = most(marks, (m) => m.over / Math.max(1, m.seen));
    report('no stairs in the wet mark', marks.every((m) => m.seen > 2000) && marked.over / marked.seen <= 0.005, `${percent(marked.over / marked.seen)} of ${marked.seen} places along the walls have a step over 0.15 m in 0.1 m after ${marked.time} s (0.5 % allowed), the largest ${marked.step.toFixed(2)} m at ${marked.at?.map((v) => v.toFixed(1)).join(', ')}; if more, look at UNEVEN in dress.js and highestAt in weather.js`);
    const { strain, cars, eye, curl, hut } = result;
    report('the front is not hollow', eye.past > 1.5 && eye.covered && eye.early > -0.6, `with the front ${eye.past.toFixed(1)} m past an eye in the street the picture is ${eye.covered ? 'brown' : 'still that of dry air'}, and it turned with the front at ${eye.early?.toFixed(1)} m (brown wanted, and not from more than 0.6 m before the front; if not, look at REACH in src/water/cover.js)`);
    report('air under the curl of the wave', curl.inside >= 4 && curl.air >= 2, `at 38.2 s ${curl.air} of 29 places lie under the crest of the wave in the bay and show dry air, ${curl.inside} lie in its foot and are brown (2 and 4 wanted; none lay in air when every sheet of water over the camera counted as water around it; if none, look at the sign in over in src/water/cover.js)`);
    report('no spray from a hut under water', hut.fell !== null && hut.fell < 46.7 && hut.young <= 100, `${hut.young} new drops at 47 s where the hut at x = 40, z = -14.5 stood, which fell at ${hut.fell?.toFixed(1)} s (100 allowed, and it has to fall before 46.7 s or this says nothing; if more, look at throws in src/water/spray.js, which stood there as a box of spray)`);
    // Not 0, because some cars do roll in a real front: it is 4 % now and was 16 % when nearly all of them were tipped over.
    report('cars are not stood on end', cars.seen > 300 && cars.over / cars.seen <= 0.08, `${percent(cars.over / cars.seen)} of ${cars.seen} looks at a car in the water from 47 to 60 s find it over 60 degrees (8 % allowed); ${cars.worst || 'none'}. If more, look at where the current pushes it (sideOf) and at what lifts it (carrying) in bodies.js`);
    const { floating } = result;
    const [pieces, flying, standing] = ['seen', 'over', 'standing'].map((name) => floating.reduce((sum, one) => sum + one[name], 0));
    const highest = most(floating, (one) => one.highest);
    report('no rubbish over the water', pieces > 200000 && flying / pieces <= 0.0015 && highest.highest <= 4, `${(flying / pieces * 100).toFixed(2)} % of ${pieces} looks at a floating piece from 46 to 60 s find it over 0.4 m above the drawn water (0.15 % allowed), ${standing} boards stand with an end 1 m over it, the highest piece ${highest.highest.toFixed(1)} m at x = ${highest.at?.toFixed(0)} after ${highest.time} s (4 allowed); it was 0.32 % and 21 m when boards stood over the crest. If more, look at up and open in src/damage/rubbish.js`);
    const lost = bodies.find((b) => b.lost.length);
    report('no body under the ground', strain.rescued <= 1000 && strain.deepest > -1, `${strain.rescued} times a body was lifted back out of the ground, at most ${(-strain.deepest).toFixed(2)} m under it (1000 times and 1 m allowed, because the sea wall stands 0.86 m in the ground and a wedged car is lifted at every step; if more, find what pushes it down, the rescue in bodies.js only hides it)`);
    report('no body flung', strain.fastest <= 30, `fastest ${strain.fastest.toFixed(1)} m/s before the cut to 13: ${strain.fastestKind} (30 allowed; if more, find what throws it, FASTEST in bodies.js only hides it)`);
    report('no piece lost', !lost, lost ? `after ${lost.time} s: ${lost.lost.join(', ')} changed without a fate; set one where damage.js changes it` : 'every changed piece has a fate');
    report('nothing hangs in the air', hanging.length === 0, hanging.length ? `${hanging.length} times, first ${hanging.slice(0, 8).join(' | ')}; a gap: find what held it in bodies.js; a shape outside its body: give the piece a "lay" as roofs.js does` : 'at 33 moments from 50 to 210 s every body rests on something, is in the water or falls freely, and is drawn where it is');
    const falls = log.filter((l) => l.how === 'collapse');
    report('houses give way', falls.length >= 3, `${falls.length} fall down (${falls.map((l) => l.time.toFixed(0)).join(', ')} s), ${log.length - falls.length} lose their ground floor; 3 collapses wanted, change HOLD in breaking.js`);
    console.log(`  what became of the pieces: ${JSON.stringify(result.fates)}`);
    console.log(`  whole event in ${result.took.toFixed(0)} s`);
  }, { ready });
  clean('console over the event', problems);
}

export async function checkPause() {
  const problems = await withPage(async (page) => {
    const got = await page.evaluate(async () => {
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
      await t.runTo(66);
      const before = await digest();
      const from = t.camera.position.toArray();
      const start = performance.now();
      while (performance.now() - start < 3000) {
        t.fly(0.05);
        await new Promise((done) => requestAnimationFrame(done));
      }
      const flown = Math.hypot(...t.camera.position.toArray().map((v, k) => v - from[k]));
      const paused = unlike(before, await digest());
      t.restart();
      const restarted = unlike(first, await digest());
      await t.runTo(66);
      return { names: Object.keys(first), flown, paused, restarted, again: unlike(before, await digest()) };
    });
    // Spray may differ between runs, because its sources are collected by the card in whatever order its threads arrive, and from
    // the drawn surface, which is renewed only when a picture is drawn. Nothing else reads the spray.
    const again = got.again.filter((name) => !['places', 'motions'].includes(name));
    const same = (names) => (names.length ? `changed: ${names.join(', ')}` : `equal bit for bit: ${got.names.join(', ')}`);
    report('pause', !got.paused.length && got.flown > 1, `${same(got.paused)}; the camera flew ${got.flown.toFixed(1)} m in 3 s meanwhile`);
    report('restart', !got.restarted.length, same(got.restarted));
    report('second run equals the first', !again.length, `${again.length ? same(again) : `solver, dressing, bodies, rubbish and pieces equal bit for bit (${got.names.length - 2} buffers)`}, at 66 s; the ${got.again.length ? 'spray drops differ, which is allowed' : 'spray drops are equal too'}`);
  }, { ready });
  clean('console while paused', problems);
}
