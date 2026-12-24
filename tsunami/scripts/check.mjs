import { withPage } from './chrome.mjs';
import { checkCamera } from './checks/camera.mjs';
import { checkEvent, checkPause } from './checks/event.mjs';
import { checkFlicker } from './checks/flicker.mjs';
import { checkPace } from './checks/pace.mjs';
import { failed, percent, report } from './checks/report.mjs';
import { checkSpeed } from './checks/speed.mjs';
import { checkStart } from './checks/start.mjs';
import { checkTrees } from './checks/trees.mjs';

const words = process.argv.slice(2);
const folder = words.find((w) => !w.startsWith('--'));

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

const parts = {
  solver: checkSolver, fall: checkFall, pause: checkPause, event: checkEvent, flicker: checkFlicker, camera: checkCamera, trees: checkTrees,
  start: () => checkStart(folder),
  pace: () => checkPace(words.find((w) => w.startsWith('--pace='))?.slice(7).split(',') ?? ['street']),
  speed: () => checkSpeed(words.find((w) => w.startsWith('--speed='))?.slice(8).split(',') ?? ['beach', 'street', 'above']),
};
const asked = words.filter((w) => w.startsWith('--') && w !== '--').map((w) => w.slice(2).split('=')[0]);
const unknown = asked.filter((name) => !parts[name]);
if (unknown.length) {
  console.error(`There is no part called ${unknown.join(', ')}: use ${Object.keys(parts).map((name) => `--${name}`).join(', ')}, or nothing for solver, fall, pause, event, flicker, camera and trees.`);
  process.exit(2);
}
try {
  for (const name of asked.length ? asked : ['solver', 'fall', 'pause', 'event', 'flicker', 'camera', 'trees']) await parts[name]();
} catch (error) {
  console.error(`not run to the end: ${error.message}`);
  process.exit(1);
}
if (failed.length) {
  console.error(`${failed.length} check(s) failed: ${failed.join(', ')}`);
  process.exit(1);
}
