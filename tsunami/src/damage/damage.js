import { BROKEN, GONE, WHOLE } from '../city/pieces.js';
import { STEP } from '../event/script.js';
import { groundHeight } from '../ground/height.js';
import { createBodies, createSampler } from './bodies.js';
import { STRENGTH, breaks, createHouse, loadOn, seeded, strengthOf } from './breaking.js';
import { heldBy, sortParts, spun, times } from './parts.js';
import { DUST } from './rubbish.js';
import { createTrees } from './trees.js';

const MOST_BODIES = 600;
const FREE = ['car', 'bin', 'bench', 'planter', 'parasol', 'sunbed', 'scooter', 'rowboat', 'fishingBoat'];
const STANDS = ['lamp', 'pole', 'tree', 'palm'];
const WALLS = ['infill', 'shopfront', 'door', 'glass'];
const KNOCKED = new Set(['infill', 'wall', 'gable', 'post', 'roof']);
const EVERY = 3;
// More than one torn wall, because a ground floor with a single broken window still holds the water back.
const TORN = 2;
const SINKS = 2.2;

const about = ([x, y, z], angle) => [x * Math.sin(angle / 2), y * Math.sin(angle / 2), z * Math.sin(angle / 2), Math.cos(angle / 2)];

export function createDamage(R, { sim, city, buildings, rubbish, stir, spray, onBreak = () => {} }) {
  const { pieces, loose, indoor } = city;
  const water = createSampler(() => sim.copies.data);
  const { riders, front, parts } = sortParts(pieces, buildings);
  const fixed = pieces.list.filter((p) => ((p.kind === 'infill' || p.kind === 'shopfront') && buildings[p.building]?.hall) || p.kind === 'sea wall' || p.kind === 'ramp wall' || p.kind === 'bollard')
    .concat(pieces.list.filter((p) => STANDS.includes(p.kind)).map((p) => ({ ...p, size: [0.3, p.size[1], 0.3] })));
  const bodies = createBodies(R, { buildings, fixed, water });
  const carried = new Set([...riders.values()].flat());
  const watched = pieces.list.filter((p) => STRENGTH[p.kind] && (p.kind !== 'sea wall' || Math.abs(p.at[2]) < 150) && (p.building < 0 || (buildings[p.building].detailed && p.at[1] < buildings[p.building].ground + 7)));
  const trees = createTrees({ pieces, plants: city.plants, water, fate: () => fate });
  const wires = pieces.list.filter((p) => p.kind === 'wire');
  // They come to lie while brown water stands over them, because nobody can then see them appear.
  const heaps = pieces.list.filter((p) => p.kind === 'heap');
  const plants = pieces.list.filter((p) => p.kind === 'plant');
  const free = pieces.list.filter((p) => FREE.includes(p.kind));

  let houses;
  let rooms;
  let moving;
  let fate;
  let log;
  let pool;

  function restart() {
    bodies.restart();
    pieces.restart();
    trees.restart();
    houses = new Map(buildings.filter((b) => b.detailed && b.family !== 'block').map((b) => [b.id, createHouse(b)]));
    rooms = new Map(buildings.filter((b) => b.hall).map((b) => [b.id, { open: 0, level: b.ground }]));
    moving = [];
    fate = new Map();
    log = [];
    pool = Object.fromEntries(Object.entries(loose).map(([kind, ids]) => [kind, [...ids]]));
    for (const p of free) {
      const plant = p.kind === 'planter' && plants.find((q) => Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) < 0.3);
      const carries = plant ? [p, plant] : [p];
      if (plant) fate.set(plant.id, 'body');
      fate.set(p.id, 'body');
      bodies.add({ kind: p.kind, id: p.id, at: p.at, turn: p.turn, size: p.size, mass: p.mass, asleep: true, parts: heldBy(p.at, p.turn, carries, pieces.where) });
    }
  }

  const offsets = (list, [x, y, z]) => list.map((p) => { const { at, turn } = pieces.where(p.id); return { id: p.id, by: [at[0] - x, at[1] - y, at[2] - z], turn }; });
  const stateOf = (id) => pieces.where(id).state;
  const flowAt = (spot) => { const w = water(spot.x, spot.z); return w ? [w.u, w.w, w.level, w.depth] : [0, 0, -99, 0]; };
  const dust = (kind, at, spread, [u, w], count, up = 0) => rubbish.burst({ kind, at, spread, speed: [u, up, w], count });

  function full() {
    if (bodies.living < MOST_BODIES) return false;
    for (const b of bodies.retire(12)) for (const o of b.parts) { pieces.setState(o.id, GONE); fate.set(o.id, 'under water'); }
    return bodies.living >= MOST_BODIES;
  }

  function burstGlass(p, [u, w]) {
    dust(DUST.glass, p.at, p.size, [u * 0.6, w * 0.6], 8 + p.size[1] * Math.max(p.size[0], p.size[2]) * 9);
  }

  function release(list, { kind, speed = [0, 0, 0], spin = [0, 0, 0], ride = true, size = null }) {
    const all = [];
    for (const p of list) {
      all.push(p);
      if (!ride) continue;
      for (const id of riders.get(p.id) ?? []) {
        const q = pieces.list[id];
        if (fate.get(id) === 'body' || stateOf(id) === GONE) continue;
        if (q.kind === 'glass') { if (stateOf(id) === WHOLE) burstGlass(q, [speed[0], speed[2]]); pieces.setState(id, GONE); fate.set(id, 'shards'); } else all.push(q);
      }
    }
    for (const p of all) { fate.set(p.id, 'body'); bodies.dropWall(p.id); if (KNOCKED.has(p.kind)) pieces.soil(p.id, 0.3); }
    if (full()) {
      for (const p of all) {
        const { at } = pieces.where(p.id);
        dust(DUST.wood, at, p.size, [speed[0], speed[2]], 26);
        pieces.setState(p.id, GONE);
        fate.set(p.id, 'shards');
      }
      return null;
    }
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const p of list) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], p.at[k] - p.size[k] / 2); high[k] = Math.max(high[k], p.at[k] + p.size[k] / 2); }
    const base = list.length === 1 ? pieces.where(list[0].id) : null;
    const lay = base && list[0].lay;
    const by = lay ? spun(base.turn, lay.by) : [0, 0, 0];
    const at = base ? base.at.map((v, k) => v + by[k]) : [0, 1, 2].map((k) => (low[k] + high[k]) / 2);
    const turn = lay ? times(base.turn, lay.turn) : base ? base.turn : [0, 0, 0, 1];
    return bodies.add({
      kind, id: list[0].id, at, turn, size: size ?? (base ? lay?.size ?? list[0].size : high.map((v, k) => v - low[k])), mass: all.reduce((sum, p) => sum + p.mass, 0), speed, spin,
      parts: heldBy(at, turn, all, pieces.where),
    });
  }

  function fromPool(kind, at, yaw, speed) {
    const id = pool[kind].pop();
    if (id === undefined || full()) return;
    pieces.place(id, at, about([0, 1, 0], yaw), WHOLE);
    release([pieces.list[id]], { kind, speed });
  }

  function open(id, torn = 1) {
    const room = rooms.get(id);
    if (!room) return;
    room.open += torn;
    if (room.open < TORN || room.through) return;
    room.through = true;
    sim.openHall(id);
    bodies.openHall(id);
    for (const p of parts.get(id)) if (p.kind === 'rooms') pieces.soil(p.id, 1);
  }

  function breakPart(p, load) {
    const spot = front.get(p.id) ?? { x: p.at[0], z: p.at[2], nx: 0, nz: 0 };
    const [u, w] = flowAt(spot);
    const inward = [-spot.nx * 1.5, -spot.nz * 1.5];
    const push = [u * 0.35 + inward[0], 0, w * 0.35 + inward[1]];
    if (p.kind === 'glass') {
      pieces.setState(p.id, BROKEN);
      fate.set(p.id, 'broken');
      burstGlass(p, [u * 0.5 + inward[0] * 1.4, w * 0.5 + inward[1] * 1.4]);
      open(p.building, 0.34);
      return;
    }
    if (p.kind === 'lamp' || p.kind === 'pole') { lean(p, load, [u, w]); return; }
    if (p.kind === 'bush' || p.kind === 'plant') {
      const here = water(p.at[0], p.at[2]);
      if (!here || here.level < p.at[1] + p.size[1] / 2 + 0.3) return;
      pieces.setState(p.id, GONE);
      fate.set(p.id, 'under water');
      return;
    }
    if (WALLS.includes(p.kind)) open(p.building);
    if (p.kind === 'infill' && seeded(p.id, 9) < 0.5) {
      dust(DUST.brick, p.at, p.size, push.filter((_, k) => k !== 1), 130, 1);
      for (const id of riders.get(p.id) ?? []) {
        const q = pieces.list[id];
        if (fate.get(id) === 'body' || stateOf(id) === GONE) continue;
        if (q.kind === 'glass') { burstGlass(q, [push[0], push[2]]); pieces.setState(id, GONE); fate.set(id, 'shards'); } else release([q], { kind: q.kind, speed: push });
      }
      bodies.dropWall(p.id);
      pieces.setState(p.id, GONE);
      fate.set(p.id, 'shards');
      return;
    }
    if (p.kind === 'sea wall') {
      spray.blast([p.at[0], 3, p.at[2]], [1, 1, p.size[2]], [Math.min(4, u), w]);
      dust(DUST.pale, p.at, p.size, [u * 0.6, w * 0.6], 60, 2);
      release([p], { kind: p.kind, speed: [Math.min(3.5, 1.2 + u * 0.35), 0.6, w * 0.3], spin: [0, 0, -0.9] });
      return;
    }
    if (p.kind === 'furniture' && seeded(p.id, 11) < 0.55) {
      dust(DUST.wood, p.at, p.size, [u, w], 12);
      pieces.setState(p.id, GONE);
      fate.set(p.id, 'shards');
      return;
    }
    if (p.kind === 'shutter') dust(DUST.pale, p.at, p.size, [u, w], 8);
    release([p], { kind: p.kind, speed: push, spin: [w * 0.12, 0, -u * 0.12] });
  }

  function lean(p, load, [u, w]) {
    fate.set(p.id, 'leaning');
    bodies.dropWall(p.id);
    const pace = Math.hypot(u, w) || 1;
    const over = load / strengthOf(p.kind, p.id);
    const goal = p.kind === 'pole' ? 0.18 + 0.5 * seeded(p.id, 4) : 0.35 + 0.95 * seeded(p.id, 4);
    moving.push({ foot: [p.at[0], p.at[1] - p.size[1] / 2, p.at[2]], axis: [w / pace, 0, -u / pace], angle: 0, goal: goal * Math.min(1.3, 0.7 + over * 0.3), pace: 0.45, list: offsets([p], [p.at[0], p.at[1] - p.size[1] / 2, p.at[2]]) });
    if (p.kind !== 'pole') return;
    for (const wire of wires) {
      const dx = Math.max(0, Math.abs(wire.at[0] - p.at[0]) - wire.size[0] / 2);
      const dz = Math.max(0, Math.abs(wire.at[2] - p.at[2]) - wire.size[2] / 2);
      if (fate.has(wire.id) || dx > 0.4 || dz > 0.4) continue;
      fate.set(wire.id, 'hanging');
      const far = [2 * wire.at[0] - p.at[0], wire.at[1] + wire.size[1] / 2, 2 * wire.at[2] - p.at[2]];
      const [lx, lz] = [p.at[0] - far[0], p.at[2] - far[2]];
      const long = Math.hypot(lx, lz) || 1;
      moving.push({ foot: far, axis: [lz / long, 0, -lx / long], angle: 0, goal: Math.asin(Math.min(0.98, (far[1] - groundHeight(p.at[0], p.at[2])) / long)), pace: 1.1, list: offsets([wire], far) });
    }
  }

  const tellOf = (b, how) => onBreak({ kind: b.family, how, at: [(b.x0 + b.x1) / 2, b.ground + b.height / 2, (b.z0 + b.z1) / 2], size: [b.x1 - b.x0, b.height, b.z1 - b.z0] });

  function collapse(b, time, [u, w]) {
    log.push({ time, id: b.id, family: b.family, how: 'collapse', at: [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2] });
    tellOf(b, 'collapse');
    sim.dropBuilding(b.id);
    bodies.dropShell(b.id);
    const mine = parts.get(b.id).filter((p) => fate.get(p.id) !== 'body' && p.state !== GONE && stateOf(p.id) !== GONE);
    const flow = [u * 0.3, w * 0.3];
    const roofs = mine.filter((p) => p.kind === 'roof');
    const middle = [(b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2];
    let k = 0;
    for (const p of roofs) release([p], { kind: 'roof', speed: [flow[0] * (0.6 + seeded(p.id, 12)), -0.4, flow[1] * (0.6 + seeded(p.id, 13))], spin: [(seeded(b.id, k++) - 0.5) * 0.9, 0, (seeded(b.id, k++) - 0.5) * 0.9] });
    for (const p of mine) {
      if (p.kind === 'roof' || carried.has(p.id) || fate.get(p.id) === 'body') continue;
      if (p.kind === 'cover') { dust(DUST.brick, p.at, p.size, flow, 9); pieces.setState(p.id, GONE); fate.set(p.id, 'shards'); continue; }
      if (p.kind === 'glass') { burstGlass(p, flow); pieces.setState(p.id, GONE); fate.set(p.id, 'shards'); continue; }
      const spot = front.get(p.id);
      if (p.kind === 'frame') { pieces.setState(p.id, GONE); fate.set(p.id, 'rubble'); continue; }
      if (p.kind === 'post' && seeded(p.id, 10) < 0.6) { dust(DUST.wood, p.at, p.size, flow, 14); pieces.setState(p.id, GONE); fate.set(p.id, 'shards'); continue; }
      const toSide = seeded(p.id, 6) * 0.9;
      release([p], { kind: p.kind === 'post' ? 'beam' : p.kind, speed: [flow[0] + spot.nx * toSide, 0, flow[1] + spot.nz * toSide], spin: [spot.nz * 0.7 * toSide, 0, -spot.nx * 0.7 * toSide] });
    }
    for (const p of mine) if (!fate.has(p.id) || fate.get(p.id) === 'broken') { dust(DUST.wood, p.at, p.size, flow, 6); pieces.setState(p.id, GONE); fate.set(p.id, 'shards'); }
    for (const p of parts.get(b.id)) if (p.kind === 'rubble') pieces.setState(p.id, WHOLE);
    const spread = [b.x1 - b.x0, 2.5, b.z1 - b.z0];
    const count = Math.round((spread[0] * spread[2]) / 14);
    for (let n = 0; n < count; n++) {
      const [r, s, t] = [seeded(b.id * 50 + n, 1), seeded(b.id * 50 + n, 2), seeded(b.id * 50 + n, 3)];
      fromPool(['beam', 'plank', 'plank', 'sheet', 'wall'][n % 5], [b.x0 + r * spread[0], b.ground + 1.2 + t * (b.height - 1), b.z0 + s * spread[2]], t * 6.28, [flow[0], 0, flow[1]]);
    }
    const heart = [middle[0], b.ground + b.height * 0.6, middle[2]];
    spray.blast(heart, [spread[0] + 2, b.height, spread[2] + 2], [u * 0.45, w * 0.45]);
    for (const kind of [DUST.wood, DUST.pale, DUST.brick]) dust(kind, heart, spread.map((v) => v * 0.95), [u * 0.4, w * 0.4], 300, 1.5);
  }

  function settle(b, time, [u, w]) {
    log.push({ time, id: b.id, family: b.family, how: 'settles', at: [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2] });
    tellOf(b, 'settles');
    for (const p of parts.get(b.id)) {
      if (p.at[1] > b.ground + 3.1 || fate.has(p.id) || carried.has(p.id) || p.state === GONE || ['frame', 'rooms', 'roof'].includes(p.kind)) continue;
      breakPart(p, 1e3);
    }
    for (const p of parts.get(b.id)) if (p.kind === 'furniture' && !fate.has(p.id)) { pieces.setState(p.id, GONE); fate.set(p.id, 'under water'); }
    const pace = Math.hypot(u, w) || 1;
    const foot = [(b.x0 + b.x1) / 2, b.ground, (b.z0 + b.z1) / 2];
    const rest = parts.get(b.id).filter((p) => !['body', 'shards'].includes(fate.get(p.id)) && stateOf(p.id) !== GONE);
    for (const p of rest) { fate.set(p.id, fate.get(p.id) ?? 'settled'); if (p.kind === 'roof') pieces.soil(p.id, 0.3); }
    bodies.dropShell(b.id);
    bodies.addShell([b.x0, b.x1, b.ground - 1, b.ground + b.height - SINKS, b.z0, b.z1]);
    spray.blast([foot[0], b.ground + 2.5, foot[2]], [b.x1 - b.x0 + 2, 3, b.z1 - b.z0 + 2], [u * 0.4, w * 0.4]);
    moving.push({ foot, axis: [w / pace, 0, -u / pace], angle: 0, goal: 0.05 + 0.06 * seeded(b.id, 8), pace: 0.06, drop: SINKS + 0.4 * seeded(b.id, 7), fallen: 0, list: offsets(rest, foot) });
    dust(DUST.brick, [foot[0], b.ground + 3, foot[2]], [b.x1 - b.x0 + 1, 3, b.z1 - b.z0 + 1], [u * 0.3, w * 0.3], 380, 1);
  }

  function animate() {
    for (const m of moving) {
      if (m.done) continue;
      m.angle = Math.min(m.goal, m.angle + m.pace * STEP * (0.35 + 2 * Math.min(1, m.angle / m.goal)));
      if (m.drop) m.fallen = Math.min(m.drop, m.fallen + STEP * (0.4 + 2.4 * m.fallen));
      m.done = m.angle >= m.goal && (!m.drop || m.fallen >= m.drop);
      const turn = about(m.axis, m.angle);
      for (const o of m.list) {
        if (['body', 'shards'].includes(fate.get(o.id))) continue;
        const by = spun(turn, o.by);
        pieces.place(o.id, [m.foot[0] + by[0], m.foot[1] + by[1] - (m.fallen ?? 0), m.foot[2] + by[2]], times(turn, o.turn));
      }
    }
  }

  function fillRooms(number) {
    for (const b of buildings) {
      const room = rooms.get(b.id);
      if (!room?.open || (number + b.id) % 4) continue;
      if (room.through) {
        const here = water((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
        const floor = b.ground + 0.13;
        room.level = Math.max(floor, Math.min(here ? here.level : floor, b.ground + 2.8));
        const [plane, things] = indoor.of.get(b.id) ?? [];
        if (plane === undefined) continue;
        if (stateOf(plane) !== GONE) pieces.setState(plane, GONE);
        const middle = [(b.x0 + b.x1) / 2, room.level, (b.z0 + b.z1) / 2];
        if (stateOf(things) === GONE || Math.abs(pieces.where(things).at[1] - room.level) > 0.004) pieces.place(things, middle, [0, 0, 0, 1], WHOLE);
        continue;
      }
      let [sum, count] = [0, 0];
      for (const [x, z] of [[b.x0 - 1.5, (b.z0 + b.z1) / 2], [b.x1 + 1.5, (b.z0 + b.z1) / 2], [(b.x0 + b.x1) / 2, b.z0 - 1.5], [(b.x0 + b.x1) / 2, b.z1 + 1.5]]) { const w = water(x, z); if (w && w.depth > 0.1) { sum += w.level; count++; } }
      const goal = count ? sum / count : b.ground;
      room.level += (goal - room.level) * (4 * STEP) / (goal > room.level ? 1.3 : 3.5);
      const state = room.level > b.ground + 0.14 ? WHOLE : GONE;
      const at = [(b.x0 + b.x1) / 2, Math.min(room.level - 0.03, b.ground + 2.9), (b.z0 + b.z1) / 2];
      for (const id of indoor.of.get(b.id) ?? []) pieces.place(id, at, [0, 0, 0, 1], state);
    }
  }

  restart();
  return {
    bodies, restart, water, trees,
    get log() { return log; },
    step(time, number) {
      for (const p of watched) {
        if (p.id % EVERY !== number % EVERY) continue;
        const was = fate.get(p.id);
        if (was) continue;
        const spot = front.get(p.id);
        const here = spot && p.building >= 0 ? water(spot.x, spot.z) : water(p.at[0], p.at[2]);
        const load = loadOn(here, p.at[1] - p.size[1] / 2, WALLS.includes(p.kind));
        if (!load || !breaks(p.kind, p.id, load)) continue;
        breakPart(p, load);
        if (fate.has(p.id)) onBreak({ kind: p.kind, how: 'breaks', at: p.at, size: p.size });
      }
      for (const [id, house] of houses) {
        if (id % EVERY !== number % EVERY) continue;
        const b = buildings[id];
        let load = 0;
        let flow = [0, 0];
        for (const [x, z] of [[b.x0 - 1.2, (b.z0 + b.z1) / 2], [b.x1 + 1.2, (b.z0 + b.z1) / 2], [(b.x0 + b.x1) / 2, b.z0 - 1.2], [(b.x0 + b.x1) / 2, b.z1 + 1.2]]) {
          const w = water(x, z);
          const here = loadOn(w, b.ground, true);
          if (here > load) { load = here; flow = [w.u, w.w]; }
        }
        if (!house.push(load, EVERY)) continue;
        houses.delete(id);
        if (b.weak) collapse(b, time, flow);
        else settle(b, time, flow);
      }
      if (number % EVERY === 0) for (const p of heaps) {
        if (fate.has(p.id)) continue;
        const here = water(p.at[0], p.at[2]);
        if (!here || here.level < p.at[1] + p.size[1] / 2 + 0.45) continue;
        pieces.setState(p.id, WHOLE);
        fate.set(p.id, 'left behind');
      }
      for (const { piece, speed, spin } of trees.step()) {
        release([piece], { kind: piece.kind, speed, spin });
        onBreak({ kind: piece.kind, how: 'breaks', at: piece.at, size: piece.size });
      }
      animate();
      fillRooms(number);
      bodies.step(time);
      for (const b of bodies.list) if (b.awake) for (const o of b.parts) {
        const by = spun(b.turn, o.by);
        if (b.touched && b.wet > (b.kind === 'tree' ? 0.03 : 0.25) && (b.muddy ?? 0) < 1) {
          b.muddy = Math.min(1, (b.muddy ?? 0) + STEP / 9);
          pieces.soil(o.id, Math.max(b.muddy, KNOCKED.has(pieces.list[o.id].kind) ? 0.3 : 0));
          if (b.kind === 'car' && b.muddy > 0.2 && seeded(o.id, 31) < 0.6) pieces.setState(o.id, BROKEN);
        }
        pieces.place(o.id, [b.at[0] + by[0], b.at[1] + by[1], b.at[2] + by[2]], times(b.turn, o.turn));
      }
      stir.next(bodies.list, water, number);
      rubbish.step(time, number);
    },
    report() {
      const out = { bodies: bodies.living, kinds: {}, awake: 0, fastest: 0, lowest: Infinity, lowestKind: '', broken: 0, lost: [], fates: {}, log, strain: { ...bodies.strain } };
      for (const b of bodies.list) {
        if (b.retired) continue;
        out.kinds[b.kind] = (out.kinds[b.kind] ?? 0) + 1;
        if (b.awake) out.awake++;
        out.fastest = Math.max(out.fastest, Math.hypot(...b.speed));
        if (!b.at.every(Number.isFinite)) out.broken++;
        const over = b.at[1] - groundHeight(b.at[0], b.at[2]);
        if (over < out.lowest) { out.lowest = over; out.lowestKind = `${b.kind} at ${b.at.map((v) => v.toFixed(1))}`; }
      }
      for (const p of pieces.list) {
        const now = fate.get(p.id);
        if (now) out.fates[now] = (out.fates[now] ?? 0) + 1;
        if (!now && p.state !== GONE && stateOf(p.id) !== p.state) out.lost.push(`${p.kind} ${p.id}`);
      }
      return out;
    },
  };
}
