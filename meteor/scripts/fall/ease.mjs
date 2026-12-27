// The engine leaves parts squeezed into each other at the bottom of a pile, under weights it cannot hold apart, so once
// the run is over they are moved apart by their real shapes, gently enough to read as the heap settling.
import { hanging, lastPose, ridesOn } from './hang.mjs';
import { deepest, nearPairs, xyz } from './overlap.mjs';
import { overGround, overlapAtMost, posed, standingPosed } from './posed.mjs';

// What the shrunk colliders let in at rest anyway, or the whole heap would be moved.
const LEAVE = 0.025;
const ROUNDS = 24;
const STEP = 0.1;
const FARTHEST = 0.3;
const SLIDE = 0.5;
const STIRRED = 0.05;
const ROUND = 0.03;
// Gives way to what it lies against, as thin metal would bend.
const THIN = new Set(['pipe', 'railing', 'cable', 'trim', 'fittings']);

const touching = (a, b) => [0, 1, 2].every((k) => a.low[k] <= b.high[k] + ROUND && b.low[k] <= a.high[k] + ROUND)
  && a.shapes.some((one) => b.shapes.some((two) => one.contactShape(a.pos, a.rot, two, b.pos, b.rot, ROUND)));

export function easeApart(scene, ways, { hz, every }) {
  const { bodies, standing, ground } = scene;
  const poses = bodies.map((body) => lastPose(body, ways.get(body)));
  const number = new Map(bodies.map((body, i) => [body, i]));
  const unit = bodies.map((body, i) => (body.host && ridesOn(body, poses[i], poses[number.get(body.host)]) ? number.get(body.host) : i));
  const moved = bodies.map((body, i) => Math.hypot(...body.at.map((v, k) => v - poses[i][k])) > STIRRED);
  const items = bodies.map((body, i) => posed(body.real, poses[i].slice(0, 3), poses[i].slice(3))).concat(standingPosed(standing));
  const delta = bodies.map(() => [0, 0, 0]);
  // What never stirred stays, or a part would leave its home with no blast behind it.
  const give = (i) => {
    if (i >= bodies.length || !moved[unit[i]] || bodies[unit[i]].sunk) return 0;
    return (THIN.has(bodies[i].kind) && unit[i] === i ? 1000 : 1) / bodies[unit[i]].mass;
  };
  const shift = (i, by) => {
    const d = delta[i];
    const to = d.map((v, k) => v + by[k]);
    const long = Math.hypot(...to);
    const share = long > FARTHEST ? FARTHEST / long : 1;
    to.forEach((v, k) => (d[k] = v * share));
  };
  const members = bodies.map(() => []);
  unit.forEach((host, i) => members[host].push(i));
  const moves = new Uint32Array(items.length);
  const place = (i) => {
    const item = items[i];
    const at = poses[i].slice(0, 3).map((v, k) => v + delta[unit[i]][k]);
    const by = at.map((v, k) => v - item.at[k]);
    if (by.some((v) => v !== 0)) moves[i]++;
    item.at = at;
    item.pos = xyz(at);
    item.low = item.low.map((v, k) => v + by[k]);
    item.high = item.high.map((v, k) => v + by[k]);
  };

  // Most of a heap lies still from the first round on, and asking the engine about every pair again takes a whole town
  // many minutes. The counts only rise, so their sum is the same only while neither of the two has moved.
  const asked = new Map();
  const between = (i, j) => {
    const key = i * items.length + j;
    const since = moves[i] + moves[j];
    let known = asked.get(key);
    // A millimetre to spare for the engine, which rounds coarser than this counts.
    if (known?.since !== since) asked.set(key, (known = { since, hit: overlapAtMost(items[i], items[j]) > LEAVE - 0.001 ? deepest(items[i], items[j]) : null }));
    return known.hit;
  };

  // Some are under the ground from home on, and lifting those would push them into all that lies on them.
  const sunk = bodies.map((body) => Math.min(-LEAVE, overGround(posed(body.real, body.at), ground)));
  for (let round = 0; round < ROUNDS; round++) {
    let worst = 0;
    nearPairs(items, (i, j) => {
      const a = i < bodies.length ? unit[i] : i, b = j < bodies.length ? unit[j] : j;
      if (a === b) return;
      const [one, two] = [give(i), give(j)];
      if (!one && !two) return;
      const hit = between(i, j);
      if (!hit || hit.depth <= LEAVE) return;
      worst = Math.max(worst, hit.depth);
      const push = Math.min(STEP, (hit.depth - LEAVE) * 0.7);
      const n = [hit.normal.x, hit.normal.y, hit.normal.z];
      // At once, or a part squeezed from many sides takes the sum of all their pushes and flies into others.
      if (one) shift(a, n.map((v) => (-v * push * one) / (one + two)));
      if (two) shift(b, n.map((v) => (v * push * two) / (one + two)));
      if (one) for (const m of members[a]) place(m);
      if (two) for (const m of members[b]) place(m);
    });
    bodies.forEach((body, i) => {
      if (unit[i] !== i || !give(i)) return;
      for (const m of members[i]) place(m);
      const low = overGround(items[i], ground);
      if (low < sunk[i]) {
        shift(i, [0, sunk[i] - low, 0]);
        for (const m of members[i]) place(m);
      }
    });
    if (!worst) break;
  }

  // A heap eased apart must still hold itself up: round whatever this left with nothing under it, nothing is moved.
  const before = new Set(hanging(scene, ways).map((one) => one.body));
  const asRun = bodies.map((body, i) => posed(body.real, poses[i].slice(0, 3), poses[i].slice(3)));
  for (let round = 0; round < 8; round++) {
    const made = new Map(bodies.map((body, i) => [body, [0, ...poses[i].slice(0, 3).map((v, k) => v + delta[unit[i]][k]), ...poses[i].slice(3)]]));
    const left = hanging(scene, made).filter((one) => !before.has(one.body));
    if (!left.length) break;
    for (const { body } of left) {
      const me = asRun[number.get(body)];
      asRun.forEach((other, j) => {
        if (touching(me, other)) delta[unit[j]].fill(0);
      });
    }
  }

  let eased = 0;
  bodies.forEach((body, i) => {
    const d = delta[unit[i]];
    const way = ways.get(body);
    if (!way?.length || Math.hypot(...d) < 0.004) return;
    eased++;
    const last = way.slice(-8);
    const long = Math.round(SLIDE * hz);
    for (let t = every; t <= long; t += every) {
      const u = t / long;
      const share = u * u * (3 - 2 * u);
      way.push(last[0] + t, last[1] + d[0] * share, last[2] + d[1] * share, last[3] + d[2] * share, ...last.slice(4));
    }
  });
  return eased;
}
