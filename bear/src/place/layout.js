import { cavityAt, inRock, rockAt } from './cave.js';
import { nearEye } from './clear.js';
import { randomFrom, smooth, noise2 } from './noise.js';
import { POOL, groundHeight, riverAt, riverHalf, riverMiddle } from './ground-height.js';
import { CLEARING_END, END_U, LENGTH, MOUTH, offWay, placeBeside, pointAt, sAt, xAt } from './path.js';

export const TRAIL_HALF = 0.35;

// Ahead and to the left of the walk as it leaves the cave, so that it rims the fur and shines into the cave.
export const SUN_YAW = pointAt(MOUTH).yaw + (25 * Math.PI) / 180;
export const SUN_WAY = [-Math.sin(SUN_YAW), -Math.cos(SUN_YAW)];

export const TRUNK_RADIUS = { a: 0.5, b: 0.24 };
export const TREE_HEIGHT = { a: 18.5, b: 13.5 };
const stemRadius = (random) => 0.14 + random() ** 1.3 * 0.16;
const leaning = (random, most) => [(random() - 0.5) * most, (random() - 0.5) * most];

const NEAR = [
  [6.6, -2.1, 'a', 0.95], [8.1, 1.55, 'a', 1], [11.3, -1.75, 'a', 0.85], [13.6, 2.1, 'b', 1.8],
  [9.4, -7.4, 'b', 1.5], [10.4, 4.4, 'a', 0.9], [4.6, -8.5, 'a', 1.1], [14.9, 4.3, 'b', 1.8], [15.6, 6.6, 'a', 1],
  [7.6, 7.8, 'b', 1.6], [2.2, -7.8, 'a', 1.05], [17.6, 8.6, 'b', 2], [16.2, 9.9, 'a', 0.8], [6.5, 10, 'a', 1],
  [3.4, 5.6, 'b', 1.7], [11.8, 8.8, 'a', 1.15], [1.5, -5.5, 'a', 1],
];

// No tree here, because the falls and the river behind them have to stay in sight.
export const inSight = (x, z) => {
  const u = -z;
  if (u <= END_U - 1.5) return false;
  return Math.abs(x - riverMiddle(u)) < riverHalf(u) + 0.6 + noise2(x * 0.5, z * 0.5, 27) * 1.2 || (u < END_U + 12 && Math.abs(x - xAt(END_U)) < 6);
};

const inCave = (x, z) => -z < MOUTH + 0.8 && z < 4 && Math.abs(x) < 3.6;

const SUN_RISE = 0.36;

function shadesWay(x, z, top) {
  for (let s = 5; s <= 17; s += 2) {
    const p = pointAt(s);
    const dx = x - p.x;
    const dz = z - p.z;
    const along = dx * SUN_WAY[0] + dz * SUN_WAY[1];
    const across = Math.abs(dx * SUN_WAY[1] - dz * SUN_WAY[0]);
    if (along > 3 && across < 4 && top - p.y > along * SUN_RISE + 0.6) return true;
  }
  return false;
}

export function trees(seed = 3) {
  const random = randomFrom(seed);
  const near = NEAR.map(([s, side, kind, size]) => {
    const at = placeBeside(s, side);
    return { kind, size, x: at.x, z: at.z, y: groundHeight(at.x, at.z) - 0.12, turn: random() * Math.PI * 2, radius: TRUNK_RADIUS[kind] * size, near: true };
  });
  const far = [];
  const taken = [...near];
  for (let tries = 0; tries < 60000 && far.length < 800; tries++) {
    const x = (random() * 2 - 1) * 52;
    const z = 22 - random() * 150;
    const d = offWay(x, z);
    const kind = random() < 0.55 ? 'a' : 'b';
    const size = 0.7 + random() * 0.55;
    if (d < 5 || inCave(x, z) || inSight(x, z) || riverAt(x, z) > 0.02) continue;
    if (random() > 0.25 + 0.75 * (1 - smooth(14, 55, d))) continue;
    if (shadesWay(x, z, groundHeight(x, z) + TREE_HEIGHT[kind] * size) && random() < 0.93) continue;
    const apart = d < 16 ? 2.9 : 2.5;
    if (taken.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < apart * apart)) continue;
    const tree = { kind, size, x, z, y: groundHeight(x, z) - 0.2, turn: random() * Math.PI * 2, radius: stemRadius(random), lean: leaning(random, 0.07), near: false };
    far.push(tree);
    taken.push(tree);
  }
  // Young firs, because their needles are the only ones low enough to stand in the walk's own view.
  const young = [];
  for (let tries = 0; tries < 4000 && young.length < 70; tries++) {
    const s = 1 + random() * (LENGTH + 1);
    const side = (random() < 0.5 ? -1 : 1) * (1.6 + random() ** 1.4 * 9);
    const at = placeBeside(s, side);
    const size = 0.06 + random() ** 1.6 * 0.2;
    if (offWay(at.x, at.z) < 1.4 || inCave(at.x, at.z) || inSight(at.x, at.z)) continue;
    if (taken.some((t) => (t.x - at.x) ** 2 + (t.z - at.z) ** 2 < 0.9)) continue;
    const tree = { kind: random() < 0.6 ? 'b' : 'a', size, x: at.x, z: at.z, turn: random() * Math.PI * 2, young: true };
    tree.radius = TRUNK_RADIUS[tree.kind] * size;
    // Sunk so far that the lowest boughs brush the ground.
    tree.y = groundHeight(at.x, at.z) - (tree.kind === 'a' ? 6 : 4.1) * size;
    if (shadesWay(at.x, at.z, tree.y + TREE_HEIGHT[tree.kind] * size) && random() < 0.8) continue;
    young.push(tree);
    taken.push(tree);
  }
  for (let tries = 0; tries < 4000 && young.length < 210; tries++) {
    const u = END_U + random() ** 1.3 * 70;
    const half = riverHalf(u);
    const x = riverMiddle(u) + (random() < 0.5 ? -1 : 1) * (half + 0.3 + random() ** 2 * 7);
    const size = 0.14 + random() ** 1.5 * 0.4;
    if (inSight(x, -u) || taken.some((t) => (t.x - x) ** 2 + (t.z + u) ** 2 < 1.4)) continue;
    const tree = { kind: random() < 0.6 ? 'b' : 'a', size, x, z: -u, turn: random() * Math.PI * 2, young: true };
    tree.radius = TRUNK_RADIUS[tree.kind] * size;
    tree.y = groundHeight(x, -u) - (tree.kind === 'a' ? 6 : 4.1) * size;
    if (shadesWay(x, -u, tree.y + TREE_HEIGHT[tree.kind] * size)) continue;
    young.push(tree);
    taken.push(tree);
  }
  // Bare poles that lost the race for light stand between the others.
  const poles = [];
  for (let tries = 0; tries < 20000 && poles.length < 380; tries++) {
    const x = (random() * 2 - 1) * 30;
    const z = 14 - random() * 70;
    if (offWay(x, z) < 4.5 || inCave(x, z) || inSight(x, z) || riverAt(x, z) > 0.02) continue;
    if (shadesWay(x, z, groundHeight(x, z) + 6) && random() < 0.85) continue;
    if (taken.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 1.6)) continue;
    const tree = { kind: 'b', size: 0.35 + random() * 0.5, x, z, y: groundHeight(x, z) - 0.15, turn: random() * Math.PI * 2, radius: 0.045 + random() * 0.075, lean: leaning(random, 0.14) };
    poles.push(tree);
    taken.push(tree);
  }
  // Single firs that stand forward of the bank, so that the valley is no corridor.
  for (let k = 0; k < 9; k++) {
    const u = END_U + 13 + k * 6 + random() * 4;
    const x = riverMiddle(u) + (k % 2 ? 1 : -1) * (riverHalf(u) + 0.8 + random());
    const size = 0.45 + random() * 0.35;
    const kind = random() < 0.5 ? 'b' : 'a';
    if (shadesWay(x, -u, groundHeight(x, -u) + TREE_HEIGHT[kind] * size * 0.5)) continue;
    young.push({ kind, size, x, z: -u, turn: random() * Math.PI * 2, young: true, radius: TRUNK_RADIUS[kind] * size * 0.7, y: groundHeight(x, -u) - (kind === 'a' ? 5 : 3.4) * size });
  }
  // Left out only now, because a tree that was never drawn would shift every later one.
  const outside = (tree) => !inRock(tree.x, tree.z);
  return { near, far: far.filter(outside), young: young.filter(outside), poles: poles.filter(outside) };
}

export const KINDS = {
  rock: { models: ['rock_moss_set_01:0', 'rock_moss_set_01:1', 'rock_moss_set_01:3', 'rock_moss_set_01:5', 'rock_moss_set_02:0', 'rock_moss_set_02:2', 'rock_moss_set_02:4', 'rock_moss_set_02:5'], reach: 1.1, tall: 0.75, sink: 0.34, hard: true },
  boulder: { models: ['boulder_01:0'], reach: 0.92, tall: 0.93, sink: 0.26, hard: true },
  pebble: { models: ['stone_01:0', 'rock_07:0', 'rock_09:0'], reach: 0.11, tall: 0.07, sink: 0.45 },
  stump: { models: ['tree_stump_01:0', 'tree_stump_02:0'], reach: 0.75, tall: 0.35, sink: 0, hard: true },
  log: { models: ['dead_tree_trunk_02:0', 'dead_tree_trunk:0'], reach: 1.6, tall: 0.4, sink: 0.12, hard: true, long: true },
  rootplate: { models: ['root_cluster_01:0'], reach: 2, tall: 1.45, sink: 0.08, hard: true },
  roots: { models: ['pine_roots:0'], reach: 0.85, tall: 0.12, sink: 0.3, long: true },
  bark: { models: ['bark_debris_01:0', 'bark_debris_01:1', 'bark_debris_01:2', 'bark_debris_01:3'], reach: 0.3, tall: 0.08, sink: 0.15 },
  branch: { models: ['dry_branches_medium_01:0', 'dry_branches_medium_01:1', 'dry_branches_medium_01:2'], reach: 0.55, tall: 0.14, sink: 0.2, long: true },
  fern: { models: ['fern_02:0', 'fern_02:1', 'fern_02:2', 'fern_02:3'], reach: 0.5, tall: 0.4, sink: 0.05, soft: true },
  shrub: { models: ['shrub_03:0', 'shrub_03:1', 'shrub_03:2', 'shrub_03:3'], reach: 0.1, tall: 0.38, sink: 0.04, soft: true },
  grass: { models: ['grass_medium_01:2', 'grass_medium_01:7', 'grass_medium_01:8', 'grass_medium_02:1', 'grass_medium_02:2', 'grass_medium_02:3'], reach: 0.11, tall: 0.2, sink: 0.06, soft: true },
  cone: { models: ['cone:0'], reach: 0.05, tall: 0.04, sink: 0.25 },
};

function put(out, kind, x, z, size, turn, pick) {
  const k = KINDS[kind];
  const reach = k.reach * size * (k.long ? 0.6 : 0.5);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  let y = groundHeight(x, z);
  let pitch = 0;
  if (k.long) {
    const a = groundHeight(x + cos * reach, z - sin * reach);
    const b = groundHeight(x - cos * reach, z + sin * reach);
    pitch = Math.atan2(a - b, 2 * reach);
    y = Math.min(y, (a + b) / 2);
  } else {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) y = Math.min(y, groundHeight(x + dx * reach, z + dz * reach) + reach * 0.15);
  }
  y = Math.max(y, groundHeight(x, z) - 0.4 * k.tall * size);
  out.push({ kind, x, z, y: y - k.sink * k.tall * size, size, turn, pitch, model: k.models[pick % k.models.length] });
}

export const clearOfTrail = (kind, size) => TRAIL_HALF + KINDS[kind].reach * size * (KINDS[kind].long ? 1 : 0.8);

export function scatter(wood = trees(), seed = 9) {
  const random = randomFrom(seed);
  const out = [];
  const one = (kind, s, side, size, turn = random() * Math.PI * 2, pick = Math.floor(random() * 64)) => {
    const at = placeBeside(s, side);
    put(out, kind, at.x, at.z, size, turn, pick);
  };
  one('log', 9.3, -3, 1.15, 0.5, 0);
  one('log', 12.4, 2.6, 0.9, 1.9, 1);
  one('rootplate', 10.2, -5.6, 0.55, 1.1);
  one('rootplate', 14.6, 6.5, 0.5, 4.2);
  one('stump', 7.3, -1.45, 0.75);
  one('stump', 11.9, 1.5, 0.6);
  one('boulder', 9, 2.7, 0.8);
  one('boulder', 16.4, -3.2, 1);
  one('boulder', 4.2, 4.4, 1.3);
  one('rock', 6.4, 1.15, 0.36);
  one('rock', 6.8, 1.6, 0.22);
  one('rock', 10, -1.25, 0.2);
  one('rock', 14.6, 1.2, 0.4);
  one('rock', 17.6, -1.5, 0.45);
  one('rock', 18.3, 1.6, 0.55);
  for (const tree of wood.near) {
    const s = sAt(-tree.z);
    if (s < -2 || s > LENGTH + 2) continue;
    for (let k = 0; k < 3; k++) {
      const turn = tree.turn + k * 2.1 + random();
      const x = tree.x + Math.cos(turn) * tree.radius * 1.5;
      const z = tree.z - Math.sin(turn) * tree.radius * 1.5;
      if (offWay(x, z) > 0.55) put(out, 'roots', x, z, 0.7 + random() * 0.4, turn, k);
    }
  }
  const strew = (kind, count, from, to, low, high, sizes, wants) => {
    let made = 0;
    for (let tries = 0; tries < count * 20 && made < count; tries++) {
      const s = from + random() * (to - from);
      const size = sizes[0] + random() ** 2 * (sizes[1] - sizes[0]);
      const side = (random() < 0.5 ? -1 : 1) * (low + random() ** 1.5 * (high - low));
      const at = placeBeside(s, side);
      const k = KINDS[kind];
      if (riverAt(at.x, at.z) > 0.3 || (k.hard && offWay(at.x, at.z) < clearOfTrail(kind, size))) continue;
      if (k.tall * size > 0.3 && inCave(at.x, at.z)) continue;
      if (k.hard && wood.near.some((t) => Math.hypot(t.x - at.x, t.z - at.z) < t.radius + k.reach * size * 0.6)) continue;
      if (offWay(at.x, at.z) < low * 0.8 || (wants && !wants(at.x, at.z))) continue;
      put(out, kind, at.x, at.z, size, random() * Math.PI * 2, Math.floor(random() * 64));
      made++;
    }
  };
  const patch = (seedOf, over) => (x, z) => noise2(x * 0.7, z * 0.7, seedOf) > over;
  strew('rock', 70, 0, LENGTH + 2, 0.8, 9, [0.1, 0.55]);
  strew('pebble', 210, 0, LENGTH + 1, 0.4, 4, [0.3, 2], patch(31, -0.1));
  strew('pebble', 30, 0, LENGTH, 0.05, 0.45, [0.1, 0.35]);
  strew('stump', 8, 3, LENGTH + 3, 2, 11, [0.6, 1.1]);
  strew('log', 7, 2, LENGTH + 2, 3.5, 12, [0.7, 1.2]);
  strew('bark', 90, 0, LENGTH, 0.65, 5, [0.6, 1.3]);
  strew('branch', 110, 0, LENGTH + 2, 1, 7, [0.45, 1.1]);
  strew('cone', 190, 1, LENGTH - 1, 0.4, 3.5, [0.7, 1.15], patch(33, -0.15));
  strew('fern', 430, 0.5, LENGTH + 3, 0.85, 11, [0.5, 1.35], patch(35, -0.05));
  strew('fern', 70, 4, CLEARING_END + 2, 0.62, 1.5, [0.35, 0.8], patch(36, 0));
  strew('shrub', 260, 0.5, LENGTH + 2, 0.6, 9, [0.5, 1.2], patch(37, 0.1));
  strew('grass', 620, 0, LENGTH, 0.42, 3.2, [0.45, 1.1], patch(39, 0));
  strew('grass', 250, 5, LENGTH + 2, 2, 10, [0.8, 1.6], patch(40, 0.15));
  const shore = (kind, count, from, to, sizes) => {
    for (let i = 0; i < count; i++) {
      const u = END_U - 0.5 + random() ** 1.5 * 55;
      const side = random() < 0.5 ? -1 : 1;
      const x = riverMiddle(u) + side * (riverHalf(u) + from + random() * (to - from));
      const size = sizes[0] + random() ** 2 * (sizes[1] - sizes[0]);
      if (KINDS[kind].hard && Math.hypot(x - xAt(END_U), u - END_U) < 5.5) continue;
      put(out, kind, x, -u, size, random() * Math.PI * 2, Math.floor(random() * 64));
      // Stones in midstream stand on the river's bed but have to break its surface.
      const thing = out[out.length - 1];
      if (from < -1.5 && KINDS[kind].hard) thing.y = Math.max(thing.y, Math.min(groundHeight(x, -u), POOL - 0.25 * KINDS[kind].tall * size));
    }
  };
  shore('boulder', 7, -1.6, 2.5, [0.8, 1.6]);
  shore('rock', 50, -1.6, 2.5, [0.5, 1.8]);
  shore('rock', 44, -8, -2, [0.8, 1.8]);
  shore('rock', 90, -2.4, 3, [0.3, 1]);
  shore('log', 14, -1, 3, [0.8, 1.5]);
  shore('fern', 220, 0, 6, [0.8, 1.7]);
  shore('shrub', 160, -0.3, 5, [1, 2.2]);
  return [...out.filter((thing) => !swallowed(thing)), ...caveDressing(seed + 1)];
}

function swallowed(thing) {
  if (thing.z < -7.5 || Math.abs(thing.x) > 6.2 || thing.z > 6.4) return false;
  const k = KINDS[thing.kind];
  const tall = k.tall * thing.size;
  // Plants would stand in the dark of the cave, and tall things would poke through its wall.
  return (tall > 0.12 || (k.soft && thing.z > -3.5)) && inRock(thing.x, thing.z);
}

function caveDressing(seed) {
  const random = randomFrom(seed);
  const out = [];
  const stone = (x, z, size) => put(out, size > 0.5 ? 'rock' : 'pebble', x, z, size > 0.5 ? size * 0.2 : size * 2.4, random() * Math.PI * 2, Math.floor(random() * 64));
  for (let i = 0; i < 1500 && out.length < 130; i++) {
    const x = (random() * 2 - 1) * 2.8;
    const z = -5.6 + random() * 8.4;
    const wall = cavityAt([x, 0.12, z]);
    if (wall > -0.02 || wall < -0.5 || Math.hypot(x, z + 0.3) < 0.9 || offWay(x, z) < 0.9) continue;
    stone(x, z, random() ** 2);
  }
  for (let i = 0, made = 0; i < 4000 && made < 90; i++) {
    const x = (random() * 2 - 1) * 5.2;
    const z = -6 + random() * 9;
    let y = 4.4;
    while (y > 0.5 && rockAt([x, y, z]) > 0) y -= 0.08;
    if (y <= 0.5 || rockAt([x, y - 0.25, z]) > 0 || nearEye([x, y, z], 0.4)) continue;
    made++;
    const kind = random() < 0.6 ? 'fern' : 'grass';
    out.push({ kind, x, z, y: y - 0.05, size: 0.45 + random() * 0.6, turn: random() * Math.PI * 2, pitch: 0, model: KINDS[kind].models[Math.floor(random() * KINDS[kind].models.length)], onRock: true });
  }
  return out;
}
