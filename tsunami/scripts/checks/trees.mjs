import { withPage } from '../chrome.mjs';
import { clean, report } from './report.mjs';

// In degrees per step of 1/60 s. Not less, because crowns that a wave covers swing by 2.4. Trees bent by the speed of the water alone jumped by 9 to 10.
const MOST_PER_STEP = 3;
// In seconds from the first 3 degrees to 30, because a tree that is over sooner looks as if it had no weight.
const LEAST_RISE = 0.4;
const NAMED = { 'palm on the promenade': ['palm', [64.3, -11.5]], 'street tree': ['tree', [107, 4.9]], 'yard tree': ['bush', [163, -75]] };
const HELP = 'if more, look at what pushes and what brakes in stepBend in src/damage/bend.js';

export async function checkTrees() {
  const problems = await withPage(async (page) => {
    const got = await page.evaluate(async (named) => {
      const t = window.__tsunami;
      const { trees } = t.damage;
      const { bending } = t.city.plants;
      const { list } = t.city.pieces;
      t.pause();
      t.restart();
      const all = trees.all.filter((one) => one.made).map(({ id, tall }) => ({ id, tall, angles: [], times: [] }));
      const kindOf = (one) => (list[one.id].kind === 'bush' && one.tall < 3 ? 'small' : list[one.id].kind);
      const spun = ([x, y, z, w], v) => {
        const s = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
        return [v[0] + w * s[0] + y * s[2] - z * s[1], v[1] + w * s[1] + z * s[0] - x * s[2], v[2] + w * s[2] + x * s[1] - y * s[0]];
      };
      // From what the card gets, piece and bend, because the state behind it says nothing about how it is handed over.
      const crownWay = (id) => {
        const [x, z, cx, cz] = bending.drawn(id);
        const angle = Math.hypot(x + cx, z + cz);
        const s = angle ? Math.sin(angle) / angle : 0;
        return spun(t.city.pieces.where(id).turn, [(x + cx) * s, Math.cos(angle), (z + cz) * s]);
      };
      const last = new Map();
      let worst = { step: 0 };
      await t.runTo(45);
      while (t.time < 58) {
        await t.runTo(t.time + 1 / 60);
        for (const one of all) {
          const way = crownWay(one.id);
          const before = last.get(one.id) ?? way;
          last.set(one.id, way);
          const step = Math.asin(Math.min(1, Math.hypot(...way.map((v, k) => v - before[k])) / 2)) * 2 * 57.3;
          // The first steps as a body count too, because there a bend that is not handed over would show as a jump. Later it tumbles.
          if (t.damage.bodies.list.some((b) => b.id === one.id)) one.loose = (one.loose ?? 0) + 1;
          const held = !(one.loose > 10);
          if (held && step > worst.step) worst = { step, id: one.id, kind: kindOf(one), at: list[one.id].at, time: t.time };
          one.angles.push(Math.acos(Math.min(1, way[1])) * 57.3);
          one.times.push(t.time);
          one.fastest = Math.max(one.fastest ?? 0, held ? step : 0);
        }
      }
      const rows = Object.entries(named).map(([name, [kind, [x, z]]]) => {
        const near = all.filter((one) => kindOf(one) === kind).sort((a, b) => Math.hypot(list[a.id].at[0] - x, list[a.id].at[2] - z) - Math.hypot(list[b.id].at[0] - x, list[b.id].at[2] - z))[0];
        const from = near.angles.findIndex((v) => v > 3);
        const goal = Math.min(30, Math.max(...near.angles) * 0.8);
        const to = near.angles.findIndex((v) => v > goal);
        return { name, at: list[near.id].at, from: near.times[from], rise: near.times[to] - near.times[from], most: Math.max(...near.angles), goal, fastest: near.fastest, line: near.angles.slice(from, from + 100).filter((_, k) => k % 9 === 0) };
      });
      return { rows, worst, count: all.length, bent: all.filter((one) => Math.max(...one.angles) > 5).length };
    }, NAMED);
    for (const { name, at, from, rise, most, goal, fastest, line } of got.rows) {
      report(`${name} bends over`, fastest <= MOST_PER_STEP && rise >= LEAST_RISE && most > 15, `at ${at.map((v) => v.toFixed(0))} it starts at ${from?.toFixed(2)} s, needs ${rise.toFixed(2)} s from 3 to ${goal.toFixed(0)} degrees (at least ${LEAST_RISE}), at most ${fastest.toFixed(2)} degrees from one step to the next (${MOST_PER_STEP} allowed; ${HELP})`);
      console.log(`  every 0.15 s: ${line.map((v) => v.toFixed(0)).join(' ')} degrees`);
    }
    const { worst } = got;
    report('no tree jumps', worst.step <= MOST_PER_STEP && got.bent > 20, `${got.bent} of ${got.count} trees bend from 45 to 58 s, the fastest by ${worst.step.toFixed(2)} degrees in one step (${worst.kind} at ${worst.at?.map((v) => v.toFixed(0))}, ${worst.time?.toFixed(2)} s; ${MOST_PER_STEP} allowed; ${HELP})`);
  }, { ready: () => window.__tsunami?.ready });
  clean('console while the trees bend', problems);
}
