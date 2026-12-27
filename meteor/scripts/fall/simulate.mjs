import { windAt } from '../../src/blast/blast.js';
import { HIT } from '../../src/ground/height.js';
import { LET_GO, pushOf } from './blast.mjs';
import { RAPIER, STILL, xyz, xyzw } from './overlap.mjs';
import { rangeAt, worldBounds } from './scene.mjs';
import { heldBy, supportOf } from './support.mjs';
import { trimHome } from './trim.mjs';

export const HZ = 120;
// A sample every second step, which is what the eye and the keys need.
export const EVERY = 2;
const LONGEST = 9;
const SOLVER = 6;
// Faster than the wave pushes anything, so only two parts that started in one another are held back by it.
const FASTEST = 27;
const PITCH = 0.5;
// Drag only counts for what is light for its size.
const LIGHT = 90;
const DRAG = 0.5 * 1.2 * 1.2;
const DRAG_FOR = 0.45;
const HARD = 3.5;
const TURNED = 1;

const rotate = ([qx, qy, qz, qw], [x, y, z]) => {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
};

function groundUnder(world, { x0, x1, z0, z1 }, ground) {
  const nx = Math.ceil((x1 - x0) / PITCH), nz = Math.ceil((z1 - z0) / PITCH);
  const heights = new Float32Array((nx + 1) * (nz + 1));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) heights[i * (nz + 1) + j] = ground(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz);
  const desc = RAPIER.ColliderDesc.heightfield(nz, nx, heights, { x: x1 - x0, y: 1, z: z1 - z0 }).setTranslation((x0 + x1) / 2, 0, (z0 + z1) / 2).setFriction(0.8);
  return world.createCollider(desc);
}

export function simulate(scene, { say = () => {} } = {}) {
  const { bodies, standing, ground } = scene;
  const dt = 1 / HZ;
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.numSolverIterations = SOLVER;
  groundUnder(world, scene.area, ground);

  const own = bodies.filter((b) => !b.host);
  const riders = bodies.filter((b) => b.host);
  const meets = trimHome(own, standing, ground);
  const statics = standing.map((points) => world.createCollider(RAPIER.ColliderDesc.convexHull(points).setFriction(0.7)));

  const make = (body, pos, rot, type) => {
    const desc = type().setTranslation(pos.x, pos.y, pos.z).setRotation(rot).setAngularDamping(0.25);
    const made = world.createRigidBody(desc);
    const sizes = body.hulls.map((points) => worldBounds([0, 0, 0], [points])).map(({ low, high }) => Math.max(0.001, (high[0] - low[0]) * (high[1] - low[1]) * (high[2] - low[2])));
    const whole = sizes.reduce((a, b) => a + b, 0);
    const colliders = body.hulls.map((points, n) => {
      const collider = RAPIER.ColliderDesc.convexHull(points);
      if (!collider) return null;
      return world.createCollider(collider.setFriction(0.7).setRestitution(0.03).setMass((body.mass * sizes[n]) / whole), made);
    }).filter(Boolean);
    return { made, colliders };
  };

  const state = own.map((body) => {
    const { made, colliders } = make(body, xyz(body.at), STILL, RAPIER.RigidBodyDesc.fixed);
    const b = scene.houses.get(body.house);
    const push = pushOf(body, b);
    const size = body.high.map((v, k) => v - body.low[k]).sort((p, q) => q - p);
    return { body, made, colliders, push, gone: false, at: 0, samples: [], slept: true, slow: 0, was: null, areaMass: body.mass / Math.max(0.05, size[0] * size[1]), area: size[0] * size[1] };
  });
  const number = new Map(own.map((body, i) => [body, i]));

  const ignored = new Map();
  const ignore = (a, b) => {
    for (const [p, q] of [[a, b], [b, a]]) {
      if (!ignored.has(p)) ignored.set(p, new Set());
      ignored.get(p).add(q);
    }
    for (const handle of [a, b]) world.getCollider(handle).setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
  };
  for (const [i, j] of meets) {
    const others = j >= 0 ? state[j].colliders : [statics[-1 - j]];
    for (const a of state[i].colliders) for (const b of others) ignore(a.handle, b.handle);
  }
  const hooks = { filterContactPair: (a, b) => (ignored.get(a)?.has(b) ? null : RAPIER.SolverFlags.COMPUTE_IMPULSE), filterIntersectionPair: () => true };
  const apart = () => {
    for (const [a, others] of ignored) {
      const one = world.getCollider(a);
      for (const b of others) {
        if (b < a) continue;
        const two = world.getCollider(b);
        const moving = [one, two].some((c) => c.parent()?.isDynamic());
        if (!moving) continue;
        const contact = one.contactCollider(two, 0.01);
        if (contact && contact.distance < 0.002) continue;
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
    made.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    if (pushed) made.setLinvel(xyz(push.speed), true);
    made.setAngvel(xyz(push.spin), true);
    // Thin plates pass through each other in one step without it.
    made.setSoftCcdPrediction(0.3);
    one.slept = false;
    one.samples.push(step, ...body.at, 0, 0, 0, 1);
    one.was = pushed ? push.speed : [0, 0, 0];
  };

  const fixed = riders.map((body) => {
    const host = state[number.get(body.host)];
    return { body, host, off: body.at.map((v, k) => v - body.host.at[k]), loose: null, samples: [] };
  });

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
  const neighboursOf = (i) => graph.carries[i].map(([to]) => to).concat(graph.carries.map((list, from) => (list.some(([to]) => to === i) ? from : -1)).filter((v) => v >= 0));

  const detach = (rider, step) => {
    const pose = riding(rider);
    const { host, body } = rider;
    const { made, colliders } = make(body, xyz(pose), xyzw(pose.slice(3)), RAPIER.RigidBodyDesc.dynamic);
    const v = host.made.linvel();
    made.setLinvel(v, true);
    made.setAngvel(host.made.angvel(), true);
    made.setSoftCcdPrediction(0.3);
    // It comes out of the wall part it sat in and what lay against that.
    const i = number.get(host.body);
    for (const j of [i, ...neighboursOf(i)]) for (const a of colliders) for (const b of state[j].colliders) ignore(a.handle, b.handle);
    rider.loose = { body, made, colliders, at: step, samples: rider.samples, slept: false, slow: 0, was: [v.x, v.y, v.z] };
  };

  const fronts = own.map((b) => b.front);
  const first = Math.floor(Math.min(...fronts) * HZ);
  const lastFront = Math.max(...fronts);
  const steps = LONGEST * HZ;
  let changed = true;
  let held = null;
  let step = first;
  const started = performance.now();

  const sample = (one, pose) => {
    const { samples } = one;
    if (one.slept) samples.push(step - EVERY, ...samples.slice(-7));
    samples.push(step, ...pose);
    one.slept = false;
  };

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
      if (pushed || since >= one.body.front + LET_GO || (held && held[i] > 1 && since >= one.body.front + 0.02)) {
        release(one, step, pushed);
        changed = true;
      }
    }

    for (const one of state.concat(fixed.map((r) => r.loose).filter(Boolean))) {
      if (!one.made.isDynamic() || one.made.isSleeping()) continue;
      const age = since - one.body.front;
      if (one.areaMass !== undefined && one.areaMass < LIGHT && age < DRAG_FOR) {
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

    world.step(undefined, hooks);
    if (step % 12 === 0) apart();

    let awake = 0;
    const settle = (one) => {
      const made = one.made;
      if (made.isSleeping()) {
        if (!one.slept) {
          one.samples.push(step, ...poseOf(made));
          one.slept = true;
        }
        return;
      }
      awake++;
      const v = made.linvel();
      let speed = Math.hypot(v.x, v.y, v.z);
      if (speed > FASTEST) {
        made.setLinvel({ x: (v.x * FASTEST) / speed, y: (v.y * FASTEST) / speed, z: (v.z * FASTEST) / speed }, true);
        speed = FASTEST;
      }
      const w = made.angvel();
      const spin = Math.hypot(w.x, w.y, w.z);
      if (spin > 14) made.setAngvel({ x: (w.x * 14) / spin, y: (w.y * 14) / spin, z: (w.z * 14) / spin }, true);
      if (step % EVERY === 0) sample(one, poseOf(made));
      // Debris trembles on a pile without end, so what has all but stopped is brought to rest the sooner the later it is.
      const age = since - one.body.front;
      const calm = age > 6 ? 3 : age > 4 ? 2 : age > 2.5 ? 1 : 0;
      made.setLinearDamping(calm > 1 && speed < 2 ? calm - 1 : 0);
      made.setAngularDamping(0.25 + (speed < 2 ? calm : 0));
      one.slow = calm && speed < 0.16 * calm && spin < 0.6 * calm ? one.slow + dt : 0;
      // Made fixed and not put to sleep: the engine then loses the ground under a sleeping body and lets it through.
      if (one.slow > 0.45) {
        made.setBodyType(RAPIER.RigidBodyType.Fixed, false);
        one.frozen = true;
        if (step % EVERY !== 0) sample(one, poseOf(made));
      }
    };
    for (const one of state) if (one.gone && !one.frozen && !one.body.sunk) settle(one);

    for (const rider of fixed) {
      if (rider.loose) {
        if (!rider.loose.frozen) settle(rider.loose);
        continue;
      }
      const { host, body } = rider;
      if (!host.gone || host.frozen || host.body.sunk) continue;
      const v = host.made.linvel();
      const jolt = host.was && step > host.at + 6 ? Math.hypot(v.x - host.was[0], v.y - host.was[1], v.z - host.was[2]) : 0;
      const q = host.made.rotation();
      const tilt = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
      // A frame of a window stays in its wall part.
      if (body.kind !== 'glass' && (jolt > HARD || tilt > TURNED)) detach(rider, step);
      else if (step % EVERY === 0 && !host.made.isSleeping()) {
        if (!rider.samples.length) rider.samples.push(host.at, ...body.at, 0, 0, 0, 1);
        rider.samples.push(step, ...riding(rider));
      } else if (host.slept && rider.samples.length && rider.samples.at(-8) < host.samples.at(-8)) {
        rider.samples.push(host.samples.at(-8), ...riding(rider));
      }
    }
    for (const one of state) {
      if (!one.gone || one.body.sunk) continue;
      const v = one.made.linvel();
      one.was = [v.x, v.y, v.z];
    }
    if (step % HZ === 0) say(`${since.toFixed(1)} s: ${awake} awake, ${((performance.now() - started) / 1000).toFixed(1)} s spent`);
    if (since > lastFront + LET_GO + 0.5 && !awake) break;
  }

  const ways = new Map();
  for (const one of state) ways.set(one.body, one.samples);
  for (const rider of fixed) ways.set(rider.body, rider.samples);
  const still = state.filter((one) => one.made.isDynamic() && !one.made.isSleeping()).length;
  const stats = { steps: step - first, seconds: (performance.now() - started) / 1000, ran: step * dt, still, met: meets.length, detached: fixed.filter((r) => r.loose).length };
  world.free();
  return { ways, stats };
}
