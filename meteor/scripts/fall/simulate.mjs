import { windAt } from '../../src/blast/blast.js';
import { HIT } from '../../src/ground/height.js';
import { BOARDS, LET_GO, pushOf } from './blast.mjs';
import { easeApart } from './ease.mjs';
import { dropHanging } from './hang.mjs';
import { RAPIER, STILL, nearPairs, shapeOf, solidOf, xyz, xyzw } from './overlap.mjs';
import { rotate } from './posed.mjs';
import { rangeAt, worldBounds } from './scene.mjs';
import { heldBy, supportOf } from './support.mjs';
import { buried, trimHome } from './trim.mjs';
import { FAR, clockOf, holdNear, roomOf } from './watch.mjs';

export const HZ = 120;
// A sample every second step, which is what the eye and the keys need.
export const EVERY = 2;
const LONGEST = 9;
const SOLVER = 6;
// The engine's own 30 Hz contacts give way under slabs of tonnes, and stiffer ones need the shorter step to stay calm.
const STIFF = 120;
const SUBSTEPS = 2;
// Faster than the wave pushes anything, so only two parts that started in one another are held back by it.
const FASTEST = 27;
const PITCH = 0.5;
// Drag only counts for what is light for its size.
const LIGHT = 90;
const DRAG = 0.5 * 1.2 * 1.2;
const DRAG_FOR = 0.45;
const LOOK = 60;
const HARD = 3.5;
const TURNED = 1;
// Parts that overlap at home are given this long to get clear of each other before they are solid to one another.
const GRACE = 0.2;
const DEEPER = 0.01;
const THROUGH = 0.1;
// Slow enough that nothing pops up out of the ground.
const RISE = 0.04;

function groundUnder(world, { x0, x1, z0, z1 }, ground) {
  const nx = Math.ceil((x1 - x0) / PITCH), nz = Math.ceil((z1 - z0) / PITCH);
  const heights = new Float32Array((nx + 1) * (nz + 1));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) heights[i * (nz + 1) + j] = ground(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz);
  const desc = RAPIER.ColliderDesc.heightfield(nz, nx, heights, { x: x1 - x0, y: 1, z: z1 - z0 }).setTranslation((x0 + x1) / 2, 0, (z0 + z1) / 2).setFriction(0.8);
  return world.createCollider(desc);
}

// Riders overlap much of what is round them at home, and are not cut as the bodies are.
function ignoreAtHome(own, state, fixed, standing, statics, ignore) {
  const items = own.map((body, i) => ({ at: body.at, hulls: body.hulls, colliders: state[i].colliders.slice(0, body.hulls.length), on: state[i] }))
    .concat(fixed.map((rider) => ({ at: rider.body.at, hulls: rider.body.hulls, colliders: rider.colliders, on: rider.host, rides: true })))
    .concat(standing.map((points, n) => ({ at: [0, 0, 0], hulls: [points], colliders: [statics[n]], on: null })))
    .filter((item) => item.hulls.length)
    .map((item) => ({ ...item, ...worldBounds(item.at, item.hulls), shapes: item.hulls.map(shapeOf), pos: xyz(item.at) }));
  nearPairs(items, (i, j) => {
    const a = items[i], b = items[j];
    if (!(a.rides || b.rides) || a.on === b.on) return;
    a.shapes.forEach((one, m) => b.shapes.forEach((two, n) => {
      if (one.contactShape(a.pos, STILL, two, b.pos, STILL, 0)?.distance < -0.003) ignore(a.colliders[m].handle, b.colliders[n].handle);
    }));
  });
}

function depthUnder(one, riding, ground) {
  const t = one.made.translation(), q = one.made.rotation();
  const com = one.made.worldCom();
  const near = ground(com.x, com.z) + 0.3;
  if (t.y - one.reach > near) return 0;
  const turn = [q.x, q.y, q.z, q.w];
  const [ux, uy, uz] = [2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z - q.w * q.x)];
  let deep = 0;
  const look = (hulls, off) => {
    for (const points of hulls) {
      for (let i = 0; i < points.length; i += 3) {
        const [px, py, pz] = [points[i] + off[0], points[i + 1] + off[1], points[i + 2] + off[2]];
        // The ground is the dear part to ask for, and a point this far up is not under it.
        if (t.y + ux * px + uy * py + uz * pz > near) continue;
        const [x, y, z] = rotate(turn, [px, py, pz]);
        deep = Math.max(deep, ground(t.x + x, t.z + z) - t.y - y);
      }
    }
  };
  look(one.body.hulls, [0, 0, 0]);
  for (const rider of riding) look(rider.body.hulls, rider.off);
  // The corners cut off at home are not in the engine's shape, and go in unfelt once the thing tilts.
  const { corners, deepest } = one.body.cut;
  for (let i = 0; i < corners.length; i += 3) {
    const [x, y, z] = rotate(turn, [corners[i], corners[i + 1], corners[i + 2]]);
    const over = ground(t.x + x, t.z + z) - t.y - y - deepest;
    if (over > 0) deep = Math.max(deep, over + THROUGH / 2);
  }
  return deep;
}

function reachOf(hulls, off = [0, 0, 0]) {
  let out = 0;
  for (const points of hulls) {
    for (let i = 0; i < points.length; i += 3) out = Math.max(out, Math.hypot(points[i] + off[0], points[i + 1] + off[1], points[i + 2] + off[2]));
  }
  return out;
}

export function simulate(scene, { say = () => {}, until = LONGEST, far = FAR } = {}) {
  const clock = clockOf(say);
  const stopped = new Map();
  const { bodies, standing, ground } = scene;
  const dt = 1 / HZ;
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt / SUBSTEPS;
  world.integrationParameters.contact_natural_frequency = STIFF;
  world.numSolverIterations = SOLVER;
  const soil = groundUnder(world, scene.area, ground);

  const own = bodies.filter((b) => !b.host);
  const riders = bodies.filter((b) => b.host);
  const meets = trimHome(own, standing, ground);
  const statics = standing.map((points) => world.createCollider(solidOf(points).setFriction(0.7)));

  const make = (body, pos, rot, type) => {
    const desc = type().setTranslation(pos.x, pos.y, pos.z).setRotation(rot).setAngularDamping(0.25).setCanSleep(false);
    const made = world.createRigidBody(desc);
    const sizes = body.hulls.map((points) => worldBounds([0, 0, 0], [points])).map(({ low, high }) => Math.max(0.001, (high[0] - low[0]) * (high[1] - low[1]) * (high[2] - low[2])));
    const whole = sizes.reduce((a, b) => a + b, 0);
    const colliders = body.hulls.map((points, n) => {
      const collider = solidOf(points);
      if (!collider) return null;
      return world.createCollider(collider.setFriction(0.7).setRestitution(0.03).setMass((body.mass * sizes[n]) / whole), made);
    }).filter(Boolean);
    return { made, colliders };
  };

  const state = own.map((body) => {
    const { made, colliders } = make(body, xyz(body.at), STILL, RAPIER.RigidBodyDesc.fixed);
    const push = pushOf(body, scene.houses.get(body.house));
    const size = body.high.map((v, k) => v - body.low[k]).sort((p, q) => q - p);
    return { body, made, colliders, push, gone: false, at: 0, samples: [], slow: 0, was: null, areaMass: body.mass / Math.max(0.05, size[0] * size[1]), area: size[0] * size[1], riding: [], reach: reachOf(body.hulls), room: far };
  });
  const number = new Map(own.map((body, i) => [body, i]));
  for (const one of state) {
    if (one.body.kind !== 'tank') continue;
    const [x, , z] = one.body.middle;
    const [roof] = state.filter(({ body }) => body.kind === 'lid' && body.level !== null && body.house === one.body.house && body.level < one.body.low[1] + 0.5
      && x > body.low[0] && x < body.high[0] && z > body.low[2] && z < body.high[2]).sort((a, b) => b.body.level - a.body.level);
    if (roof) one.push = { ...one.push, releaseAt: roof.push.releaseAt, speed: roof.push.speed, holds: roof.push.holds };
  }

  const ignored = new Map();
  const ignore = (a, b, lasting = false) => {
    const contact = lasting ? null : world.getCollider(a).contactCollider(world.getCollider(b), 0);
    const pair = { home: contact ? -contact.distance : 0, lasting };
    for (const [p, q] of [[a, b], [b, a]]) {
      if (!ignored.has(p)) ignored.set(p, new Map());
      ignored.get(p).set(q, pair);
    }
    for (const handle of [a, b]) world.getCollider(handle).setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
  };
  for (const [i, j] of meets) {
    const others = j >= 0 ? state[j].colliders : [statics[-1 - j]];
    for (const a of state[i].colliders) for (const b of others) ignore(a.handle, b.handle);
  }
  const hooks = { filterContactPair: (a, b) => (ignored.get(a)?.has(b) ? null : RAPIER.SolverFlags.COMPUTE_IMPULSE), filterIntersectionPair: () => true };
  // rapier.js drops the hooks of a step that is given no event queue, and then nothing is ever let through.
  const events = new RAPIER.EventQueue(true);
  // What rides a wall part is part of it to the engine, or the wall part would carry it through whatever it meets.
  const fixed = riders.map((body) => {
    const host = state[number.get(body.host)];
    const off = body.at.map((v, k) => v - body.host.at[k]);
    buried(body, ground);
    body.hulls = body.hulls.filter(shapeOf);
    const colliders = body.hulls.map((points) => world.createCollider(solidOf(points).setTranslation(...off).setFriction(0.7).setRestitution(0.03).setMass(0), host.made));
    host.colliders.push(...colliders);
    const rider = { body, host, off, colliders, loose: null, samples: [] };
    host.riding.push(rider);
    host.reach = Math.max(host.reach, reachOf(body.hulls, off));
    return rider;
  });
  ignoreAtHome(own, state, fixed, standing, statics, ignore);
  for (const one of state) one.room = roomOf(one.riding, far);
  const forget = (handle) => {
    for (const other of ignored.get(handle)?.keys() ?? []) ignored.get(other)?.delete(handle);
    ignored.delete(handle);
  };
  const letGoAt = new Map();
  const apart = (step) => {
    for (const [a, others] of ignored) {
      const one = world.getCollider(a);
      for (const [b, pair] of others) {
        if (b < a) continue;
        const two = world.getCollider(b);
        const moving = [one, two].some((c) => c.parent()?.isDynamic());
        if (!moving) continue;
        const contact = one.contactCollider(two, 0.01);
        const long = step - Math.min(...[one, two].map((c) => letGoAt.get(c.parent()?.handle) ?? Infinity)) >= GRACE * HZ;
        if (contact && contact.distance < 0.002 && (pair.lasting || !(long || -contact.distance > pair.home + DEEPER))) continue;
        others.delete(b);
        ignored.get(b)?.delete(a);
      }
      if (!others.size) ignored.delete(a);
    }
  };

  const graph = supportOf(own, standing, ground);
  const gone = new Uint8Array(own.length);

  const release = (one, step, pushed) => {
    const { body, made, push } = one;
    one.gone = true;
    one.at = step;
    gone[number.get(body)] = 1;
    if (body.sunk) return;
    letGoAt.set(made.handle, step);
    made.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    if (pushed) made.setLinvel(xyz(push.speed), true);
    made.setAngvel(xyz(push.spin), true);
    // Thin plates pass through each other in one step without it. The other kind of CCD left things hanging in mid air.
    made.setSoftCcdPrediction(0.3);
    one.samples.push(step, ...body.at, 0, 0, 0, 1);
    one.was = pushed ? push.speed : [0, 0, 0];
  };

  const settled = new Set();
  // A body made fixed on one that still moves would be left in the air when that one goes.
  const rests = (one) => one.colliders.some((mine) => {
    let under = false;
    world.contactPairsWith(mine, (other) => {
      const holder = other.parent();
      if (under || (holder && !settled.has(holder.handle))) return;
      world.contactPair(mine, other, (manifold, flipped) => {
        const n = manifold.normal();
        if ((flipped ? -n.y : n.y) > -0.15) return;
        for (let k = 0; k < manifold.numContacts(); k++) under ||= manifold.contactDist(k) < 0.02;
      });
    });
    return under;
  });
  // Squeezed by what will not give way and with nothing under it, friction alone would hold it up there for good.
  const letThrough = (one) => {
    for (const mine of one.colliders) {
      const fixedOnes = [];
      world.contactPairsWith(mine, (other) => {
        const holder = other.parent();
        if (!holder || settled.has(holder.handle)) fixedOnes.push(other.handle);
      });
      for (const other of fixedOnes) ignore(mine.handle, other, true);
    }
  };
  const freeze = (one) => {
    one.made.setBodyType(RAPIER.RigidBodyType.Fixed, false);
    settled.add(one.made.handle);
    one.frozen = true;
  };

  const poseOf = (made) => {
    const t = made.translation(), r = made.rotation();
    return [t.x, t.y, t.z, r.x, r.y, r.z, r.w];
  };
  const riding = (rider) => {
    const pose = poseOf(rider.host.made);
    const q = pose.slice(3);
    const off = rotate(q, rider.off);
    return [pose[0] + off[0], pose[1] + off[1], pose[2] + off[2], ...q];
  };
  const neighbours = graph.carries.map((list) => list.map(([to]) => to));
  graph.carries.forEach((list, from) => list.forEach(([to]) => neighbours[to].push(from)));

  const detach = (rider, step) => {
    const pose = riding(rider);
    const { host, body } = rider;
    host.colliders = host.colliders.filter((one) => !rider.colliders.includes(one));
    host.riding = host.riding.filter((one) => one !== rider);
    // What it was let through while it rode it is let through still, or the two would burst apart now.
    const passed = rider.colliders.map((one) => [...(ignored.get(one.handle)?.keys() ?? [])]);
    for (const one of rider.colliders) {
      forget(one.handle);
      world.removeCollider(one, false);
    }
    const { made, colliders } = make(body, xyz(pose), xyzw(pose.slice(3)), RAPIER.RigidBodyDesc.dynamic);
    passed.forEach((others, n) => { for (const other of others) ignore(colliders[n].handle, other); });
    // The speed of its own place on the host: with the host's middle one, a spinning wall part sweeps into it and shoots it off.
    const v = host.made.velocityAtPoint(made.worldCom());
    made.setLinvel(v, true);
    made.setAngvel(host.made.angvel(), true);
    made.setSoftCcdPrediction(0.3);
    letGoAt.set(made.handle, step);
    // It comes out of the wall part it sat in and what lay against that.
    const i = number.get(host.body);
    for (const j of [i, ...neighbours[i]]) for (const a of colliders) for (const b of state[j].colliders) ignore(a.handle, b.handle);
    // What it starts deep in would shoot it out at tens of metres a second, or keep it wedged if that will not give way.
    // The ignores above end at once for a host long gone, so these hold until the two are apart.
    for (const a of colliders) {
      const inside = [];
      world.intersectionsWithShape(a.translation(), a.rotation(), a.shape, (other) => {
        if (other.handle !== soil.handle && !colliders.some((c) => c.handle === other.handle) && a.contactCollider(other, 0)?.distance < -DEEPER) inside.push(other.handle);
        return true;
      });
      for (const other of inside) ignore(a.handle, other, true);
    }
    rider.loose = { body, made, colliders, riding: [], reach: reachOf(body.hulls), at: step, samples: rider.samples, slow: 0, was: [v.x, v.y, v.z], room: far };
  };

  const fronts = own.map((b) => b.front);
  const first = Math.floor(Math.min(...fronts) * HZ);
  const lastFront = Math.max(...fronts);
  const steps = until * HZ;
  let changed = true;
  let lifted = 0;
  let held = null;
  let step = first;
  const started = performance.now();
  clock.stage(`homes trimmed and the world of ${bodies.length} bodies built`);

  // Taken after the step, so it is the next one's time, and no two samples of a body share a time.
  const sample = (one, pose) => one.samples.push(step + 1, ...pose);

  for (; step < steps; step++) {
    const since = step * dt;
    if (changed && step % 4 === 0) {
      held = heldBy(graph, gone);
      changed = false;
    }
    for (let i = 0; i < state.length; i++) {
      const one = state[i];
      if (one.gone || since < one.body.front) continue;
      const pushed = since >= one.push.releaseAt && since < one.body.front + LET_GO;
      if (pushed || since >= one.body.front + LET_GO || (!one.push.holds && held && held[i] > 1 && since >= one.body.front + 0.02)) {
        release(one, step, pushed);
        changed = true;
      }
    }

    for (const one of state) {
      if (!one.made.isDynamic()) continue;
      const age = since - one.body.front;
      if (one.areaMass < LIGHT && age < DRAG_FOR && !BOARDS.has(one.body.kind)) {
        const r = rangeAt(one.body.middle[0], one.body.middle[2]);
        const wind = windAt(r, since);
        const t = one.made.translation();
        const out = Math.hypot(t.x - HIT.x, t.z - HIT.z) || 1;
        const v = one.made.linvel();
        const [wx, wz] = [(wind * (t.x - HIT.x)) / out, (wind * (t.z - HIT.z)) / out];
        const off = Math.hypot(wx - v.x, v.y, wz - v.z);
        const share = Math.min(0.5, (DRAG * off * dt) / one.areaMass);
        one.made.setLinvel({ x: v.x + (wx - v.x) * share, y: v.y - v.y * share, z: v.z + (wz - v.z) * share }, true);
      }
    }

    for (let n = 0; n < SUBSTEPS; n++) world.step(events, hooks);
    if (step % 4 === 0) apart(step);

    let awake = 0;
    const settle = (one) => {
      const made = one.made;
      awake++;
      // The engine's ground has no thickness: what got under it in one step would fall for good.
      const com = made.worldCom();
      const sunk = ground(com.x, com.z) - com.y;
      if (sunk > 0.04) {
        const t = made.translation(), u = made.linvel();
        made.setTranslation({ x: t.x, y: t.y + sunk + 0.02, z: t.z }, true);
        made.setLinvel({ x: u.x * 0.6, y: Math.max(0, u.y), z: u.z * 0.6 }, true);
        lifted++;
      }
      // Its middle can be above ground while the end of a long or flat thing has gone through it.
      const deep = step % 4 === 0 ? depthUnder(one, one.riding, ground) : 0;
      if (deep > THROUGH) {
        const t = made.translation(), u = made.linvel();
        made.setTranslation({ x: t.x, y: t.y + Math.min(RISE, deep - THROUGH / 2), z: t.z }, true);
        made.setLinvel({ x: u.x * 0.6, y: Math.max(0, u.y), z: u.z * 0.6 }, true);
      }
      const v = made.linvel();
      let speed = Math.hypot(v.x, v.y, v.z);
      if (speed > FASTEST) {
        made.setLinvel({ x: (v.x * FASTEST) / speed, y: (v.y * FASTEST) / speed, z: (v.z * FASTEST) / speed }, true);
        speed = FASTEST;
      }
      const w = made.angvel();
      const spin = Math.hypot(w.x, w.y, w.z);
      if (spin > 14) made.setAngvel({ x: (w.x * 14) / spin, y: (w.y * 14) / spin, z: (w.z * 14) / spin }, true);
      if (step % EVERY === 0) sample(one, holdNear(one, poseOf(made), since, stopped));
      // Debris trembles on a pile without end, so what has all but stopped is brought to rest the sooner the later it is.
      const age = since - one.body.front;
      const calm = age > 6 ? 3 : age > 4 ? 2 : age > 2.5 ? 1 : 0;
      made.setLinearDamping(calm > 1 && speed < 2 ? calm - 1 : 0);
      made.setAngularDamping(0.25 + (speed < 2 ? calm : 0));
      // By how far it got and not by its speed: a thin thing held on two sides reports speed while it goes nowhere.
      if (step - (one.mark?.step ?? -Infinity) < LOOK) return;
      const pose = poseOf(made);
      const still = one.mark && Math.hypot(pose[0] - one.mark.pose[0], pose[1] - one.mark.pose[1], pose[2] - one.mark.pose[2]) < 0.035 * calm
        && 2 * Math.acos(Math.min(1, Math.abs(pose[3] * one.mark.pose[3] + pose[4] * one.mark.pose[4] + pose[5] * one.mark.pose[5] + pose[6] * one.mark.pose[6]))) < 0.15 * calm;
      one.mark = { step, pose };
      if (!calm || !still) return;
      if (!rests(one)) {
        if (calm > 1) letThrough(one);
        return;
      }
      // Made fixed and never put to sleep: the engine loses the ground under a sleeping body and lets it through.
      freeze(one);
      if (step % EVERY !== 0) sample(one, pose);
    };
    for (const one of state) if (one.gone && !one.frozen && !one.body.sunk) settle(one);

    for (const rider of fixed) {
      if (rider.loose) {
        if (!rider.loose.frozen) settle(rider.loose);
        continue;
      }
      const { host, body } = rider;
      if (!host.gone || host.body.sunk) continue;
      if (host.frozen) {
        if (rider.samples.length && rider.samples.at(-8) < host.samples.at(-8)) rider.samples.push(host.samples.at(-8), ...riding(rider));
        continue;
      }
      const v = host.made.linvel();
      const jolt = host.was && step > host.at + 6 ? Math.hypot(v.x - host.was[0], v.y - host.was[1], v.z - host.was[2]) : 0;
      const q = host.made.rotation();
      const tilt = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
      // A frame of a window stays in its wall part.
      if (body.kind !== 'glass' && (jolt > HARD || tilt > TURNED)) detach(rider, step);
      else if (step % EVERY === 0) {
        if (!rider.samples.length) rider.samples.push(host.at, ...body.at, 0, 0, 0, 1);
        rider.samples.push(step + 1, ...riding(rider));
      }
    }
    for (const one of state) {
      if (!one.gone || one.body.sunk) continue;
      const v = one.made.linvel();
      one.was = [v.x, v.y, v.z];
    }
    if (step % HZ === 0) clock.second(step, steps, HZ, awake);
    if (since > lastFront + LET_GO + 0.5 && !awake) break;
  }

  const ways = new Map();
  for (const one of state) ways.set(one.body, one.samples);
  for (const rider of fixed) ways.set(rider.body, rider.samples);
  const still = state.concat(fixed.map((r) => r.loose).filter(Boolean)).filter((one) => one.made.isDynamic()).length;
  const stats = { steps: step - first, seconds: (performance.now() - started) / 1000, ran: step * dt, still, met: meets.length, detached: fixed.filter((r) => r.loose).length, lifted };
  events.free();
  world.free();
  stats.stopped = [...stopped.values()];
  // A run cut short is for timing: its parts still fly, and setting all of them down would take far longer than it did.
  if (until < LONGEST) return { ways, stats };
  clock.stage('run over, easing apart what is inside something');
  stats.eased = easeApart(scene, ways, { hz: HZ, every: EVERY });
  clock.stage('eased apart, setting down what hangs');
  stats.dropped = dropHanging(scene, ways, { hz: HZ, every: EVERY });
  clock.stage('set down');
  return { ways, stats };
}
