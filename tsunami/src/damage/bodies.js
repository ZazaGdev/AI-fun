import { GRAVITY, STEP } from '../event/script.js';
import { GRID, groundHeight } from '../ground/height.js';
import { seeded } from './breaking.js';
import { FASTEST, FULL, filled, waterForce } from './float.js';

const [FIXED, HEAVY, LIGHT] = [1, 2, 4];
// Light things pass through each other, because parts that start inside one another would otherwise burst apart.
const GROUPS = { fixed: (FIXED << 16) | 7, heavy: (HEAVY << 16) | 7, light: (LIGHT << 16) | FIXED | HEAVY, frail: (LIGHT << 16) | FIXED };
// Things up to this many kg give way to cars and boats, because pressed by one against a palm they shot out sideways at 30 m/s.
const FRAIL = 10;
const HEAVIES = new Set(['car', 'rowboat', 'fishingBoat', 'tank', 'planter', 'bench', 'bin', 'scooter']);
// The least share of a light thing that sits in the water, because one that pushes away seven times its weight hops out of every wave.
const SUNK = 0.35;
// Water that stands higher than on both of its sides, seen over these metres, was thrown up at a wall.
// Up to `flood` metres over the ground it carries all the same, because the flood itself stands that high.
const HEAP = { reaches: [5, 10, 15], over: 0.5, flood: 5 };
// Of its height, and much less than the leaves reach: they are soft, and a box as wide as they are stood in the front of the house
// beside the tree and was thrown half a metre down in the step in which the tree came loose.
const CROWN = 0.07;
const EDGE = { x0: -260, x1: 420, z0: -288, z1: 288 };

const boxes = {
  car: ([w, , l]) => [[0, -0.01, 0, w / 2, 0.36, l / 2], [0, 0.55, 0.15, w * 0.4, 0.24, l * 0.27], [0, -0.46, 0, w * 0.42, 0.12, l * 0.33]],
  fishingBoat: () => [[0, -0.75, 0, 1.2, 0.75, 3.7], [0, 0.7, 0.4, 0.8, 0.9, 1]], rowboat: () => [[0, -0.1, 0, 0.62, 0.28, 1.8]],
  lamp: ([, h]) => [[0, 0, 0, 0.09, h / 2, 0.09]], pole: ([, h]) => [[0, 0, 0, 0.13, h / 2, 0.13], [0, h * 0.43, 0, 0.85, 0.06, 0.06]], tree: ([, h]) => [[0, -h * 0.1, 0, 0.15, h * 0.4, 0.15], [0, h * 0.25, 0, h * CROWN, h * 0.15, h * CROWN]],
  parasol: () => [[0, 0, 0, 0.05, 1.15, 0.05], [0, 0.95, 0, 0.9, 0.12, 0.9]], 'road sign': () => [[0, 0, 0, 0.05, 1.3, 0.05], [0, 1.1, 0, 0.05, 0.28, 0.28]],
};
const middleOf = { car: [0, -0.24, -0.34], rowboat: [0, -0.22, 0.1], fishingBoat: [0, -1.05, 0.2], lamp: [0, -0.8, 0], tree: [0, 0.2, 0], bin: [0, -0.2, 0], 'road sign': [0, 0, 0] };
const floorOf = { car: 0.36, bin: 0.1, fishingBoat: 0.2 };
// Where the current pushes from the side, because floor and wheels stand in it too: pushed above its centre of mass, as high as
// the air in it lifts it, nearly every car rolled over and stood on its nose.
const sideOf = { car: -0.135 };
const waterBox = { fishingBoat: [2.6, 3, 7.6], tree: [1.1, 5, 1.1], lamp: [0.2, 7, 0.2], pole: [0.3, 8.4, 0.3], fence: [0.3, 1, 3] };

export function createBodies(R, { buildings, fixed = [], water, cell = 1 }) {
  const first = (() => {
    const world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
    world.timestep = STEP;
    const [nx, nz] = [Math.round((EDGE.x1 - EDGE.x0) / cell), Math.round((EDGE.z1 - EDGE.z0) / cell)];
    const heights = new Float32Array((nx + 1) * (nz + 1));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) heights[i * (nz + 1) + j] = groundHeight(EDGE.x0 + i * cell, EDGE.z0 + j * cell);
    const put = (desc) => world.createCollider(desc.setCollisionGroups(GROUPS.fixed).setFriction(0.6));
    put(R.ColliderDesc.heightfield(nz, nx, heights, { x: nx * cell, y: 1, z: nz * cell }).setTranslation((EDGE.x0 + EDGE.x1) / 2, 0, (EDGE.z0 + EDGE.z1) / 2));
    const box = (x0, x1, y0, y1, z0, z1) => put(R.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2).setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)).handle;
    for (const [x0, x1, z0, z1] of [[EDGE.x0 - 4, EDGE.x0 + 2, -300, 300], [EDGE.x1 - 2, EDGE.x1 + 4, -300, 300], [-300, 450, EDGE.z0 - 4, EDGE.z0 + 2], [-300, 450, EDGE.z1 - 2, EDGE.z1 + 4]]) box(x0, x1, -20, 60, z0, z1);
    const shells = new Map();
    for (const b of buildings) {
      const [y0, y1] = [b.ground - 1, b.ground + b.height];
      if (!b.hall) { shells.set(b.id, [box(b.x0, b.x1, y0, y1, b.z0, b.z1)]); continue; }
      // The ground floor stays open for some metres behind its walls, so that cars and rubbish can be driven in.
      const deep = Math.min(2.6, (b.x1 - b.x0) / 3, (b.z1 - b.z0) / 3);
      shells.set(b.id, [box(b.x0, b.x1, b.ground + 2.9, y1, b.z0, b.z1), box(b.x0 + deep, b.x1 - deep, y0, b.ground + 3, b.z0 + deep, b.z1 - deep)]);
    }
    const walls = new Map();
    for (const { id, at, size } of fixed) walls.set(id, box(at[0] - Math.max(0.1, size[0] / 2), at[0] + Math.max(0.1, size[0] / 2), at[1] - size[1] / 2, at[1] + size[1] / 2, at[2] - Math.max(0.1, size[2] / 2), at[2] + Math.max(0.1, size[2] / 2)));
    const saved = world.takeSnapshot();
    world.free();
    return { saved, shells, walls };
  })();

  let world = R.World.restoreSnapshot(first.saved);
  const list = [];
  const out = new Float64Array(6);
  const v = { x: 0, y: 0, z: 0 };
  const q = { x: 0, y: 0, z: 0, w: 1 };
  let tick = 0;
  const strain = { fastest: 0, fastestKind: '', rescued: 0, deepest: 0 };
  const dropped = new Set();
  // Each only once, because Rapier gives the slot to the next collider: an old handle then takes away the collider of some
  // other body, which has no weight from then on and hangs in the air until the end.
  const drop = (handle) => {
    if (dropped.has(handle)) return;
    dropped.add(handle);
    world.removeCollider(world.getCollider(handle), true);
  };

  function read(b) {
    const { body } = b;
    body.translation(v); b.at[0] = v.x; b.at[1] = v.y; b.at[2] = v.z;
    body.rotation(q); b.turn[0] = q.x; b.turn[1] = q.y; b.turn[2] = q.z; b.turn[3] = q.w;
    body.linvel(v); b.speed[0] = v.x; b.speed[1] = v.y; b.speed[2] = v.z;
    body.angvel(v); b.spin[0] = v.x; b.spin[1] = v.y; b.spin[2] = v.z;
  }

  const along = ([x, y, z, w], k, lx, lz) => {
    const [ax, az] = [[1 - 2 * (y * y + z * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 1 - 2 * (x * x + y * y)]][k];
    return ax * lx + az * lz;
  };

  // Needed because water that shoots up at a house front is falling again and carries nothing: taken for still water it bore cars
  // up to the roofs, 10 m over the street.
  function carrying([x, , z]) {
    let top = Infinity;
    for (const reach of HEAP.reaches) for (const [a, b] of [[reach, 0], [0, reach]]) {
      const beside = Math.max(water(x - a, z - b)?.level ?? -Infinity, water(x + a, z + b)?.level ?? -Infinity);
      if (beside > -Infinity) top = Math.min(top, beside + HEAP.over);
    }
    return Math.max(top, groundHeight(x, z) + HEAP.flood);
  }

  // Without this push a board can stand on its edge for ever, because the lift on its corners is the same on both sides.
  // Not in the air, where nothing could turn it.
  function lieDown({ body, turn, flat, mass, size, at, wet }) {
    if (!wet && at[1] - groundHeight(at[0], at[2]) > Math.max(...size)) return;
    const [x, y, z, w] = turn;
    const axis = [[1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]][flat];
    const up = Math.abs(axis[1]);
    if (up > 0.93) return;
    const flatly = Math.hypot(axis[0], axis[2]) || 1;
    const [lx, lz] = [axis[2] / flatly, -axis[0] / flatly];
    // Only the width across the turn counts, because a push meant for the length spins a long thin board to and fro.
    const width = Math.max(...[0, 1, 2].filter((k) => k !== flat).map((k) => size[k] * Math.sqrt(Math.max(0, 1 - along(turn, k, lx, lz) ** 2))));
    const push = (axis[1] < 0 ? 1 : -1) * mass * GRAVITY * width * 0.09;
    body.addTorque({ x: axis[2] * push, y: 0, z: -axis[0] * push }, true);
  }

  return {
    list,
    strain,
    get world() { return world; },
    get living() { return list.reduce((n, b) => n + (b.retired ? 0 : 1), 0); },
    // Only what has been under water for some seconds may go, because the eye must never see a thing vanish.
    retire(count) {
      const gone = list.filter((b) => !b.retired && b.soaked > 8 && b.kind !== 'car' && b.kind !== 'fishingBoat').sort((a, b) => b.soaked - a.soaked || a.born - b.born).slice(0, count);
      for (const b of gone) { world.removeRigidBody(b.body); b.retired = true; b.awake = false; b.wet = 0; }
      return gone;
    },
    dropShell(id) { first.shells.get(id)?.forEach(drop); },
    openHall(id) { first.shells.get(id)?.slice(1).forEach(drop); },
    addShell([x0, x1, y0, y1, z0, z1]) { world.createCollider(R.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2).setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).setCollisionGroups(GROUPS.fixed).setFriction(0.6)); },
    dropWall(id) { if (first.walls.has(id)) drop(first.walls.get(id)); },
    add({ kind, id, at, turn = [0, 0, 0, 1], size, mass, parts = null, speed = [0, 0, 0], spin = [0, 0, 0], asleep = false, seed = id }) {
      const weight = Math.max(2, mass);
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...at).setRotation({ x: turn[0], y: turn[1], z: turn[2], w: turn[3] })
        .setLinvel(...speed).setAngvel({ x: spin[0], y: spin[1], z: spin[2] }).setLinearDamping(0.05).setAngularDamping(0.25).setSleeping(asleep).setCcdEnabled(kind === 'car' && !asleep));
      const middle = middleOf[kind] ?? [0, 0, 0];
      const group = HEAVIES.has(kind) ? GROUPS.heavy : weight > FRAIL ? GROUPS.light : GROUPS.frail;
      const shapes = (boxes[kind] ?? (([x, y, z]) => [[0, 0, 0, Math.max(0.04, x * 0.47), Math.max(0.04, y * 0.47), Math.max(0.04, z * 0.47)]]))(size);
      shapes.forEach(([x, y, z, hx, hy, hz], i) => {
        const desc = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(kind === 'car' ? 0.45 : 0.55).setRestitution(0.05).setCollisionGroups(group);
        const [a, b, c] = size.map((s) => Math.max(0.25, s) ** 2);
        if (i) desc.setMass(0);
        else desc.setMassProperties(weight, { x: middle[0] - x, y: middle[1] - y, z: middle[2] - z }, { x: weight * (b + c) / 12, y: weight * (a + c) / 12, z: weight * (a + b) / 12 }, { x: 0, y: 0, z: 0, w: 1 });
        world.createCollider(desc, body);
      });
      const box = waterBox[kind] ?? size.map((s) => Math.max(0.05, s));
      const closed = kind === 'parasol' && seeded(seed, 6) < 0.8 ? 0.001 : FULL[kind] ?? 0.4;
      const thin = size.indexOf(Math.min(...size));
      const made = {
        flat: HEAVIES.has(kind) || size[thin] > 0.35 * Math.min(...size.filter((_, k) => k !== thin)) ? -1 : thin,
        kind, id, body, parts, size: box, mass: weight, full: HEAVIES.has(kind) ? closed : Math.min(closed, weight / (1000 * box[0] * box[1] * box[2] * SUNK)), low: floorOf[kind] ?? 0, side: sideOf[kind], top: Infinity, middle,
        at: [...at], turn: [...turn], speed: [...speed], spin: [...spin], fill: 0, fillTime: 20 + 40 * seeded(seed, 2), sinks: seeded(seed, 3) < 0.35, awake: !asleep, touched: false, born: list.length, soaked: 0,
      };
      list.push(made);
      return made;
    },
    step(time) {
      for (const b of list) {
        if (b.retired) continue;
        const { body } = b;
        const near = water(b.at[0], b.at[2]);
        const deep = near ? near.level - (b.at[1] - b.size[1] / 2) : 0;
        if (body.isSleeping() && deep < 0.22) { b.awake = false; continue; }
        read(b);
        if (b.kind === 'car' || b.kind === 'fishingBoat' || b.kind === 'rowboat') {
          if (deep > 0.4) b.fill = Math.min(1, b.fill + STEP / b.fillTime / (b.kind === 'car' ? 1 : 3));
          b.full = FULL[b.kind] + (Math.min(FULL[b.kind], filled(b.mass, b.size, b.sinks && b.kind === 'car')) - FULL[b.kind]) * (b.kind === 'car' ? b.fill : b.fill * 0.55);
        }
        if (HEAVIES.has(b.kind)) b.top = carrying(b.at);
        waterForce(b, water, out, time);
        const moving = Math.hypot(...b.speed) > 0.12;
        body.resetForces(false);
        body.resetTorques(false);
        if (out.wet > 0.02 && (moving || out.depth > 0.3)) {
          const [w0, w1, w2, w3] = b.turn;
          const [mx, my, mz] = b.middle;
          const [tx, ty, tz] = [2 * (w1 * mz - w2 * my), 2 * (w2 * mx - w0 * mz), 2 * (w0 * my - w1 * mx)];
          const c = [mx + w3 * tx + w1 * tz - w2 * ty, my + w3 * ty + w2 * tx - w0 * tz, mz + w3 * tz + w0 * ty - w1 * tx];
          body.addForce({ x: out[0], y: out[1], z: out[2] }, true);
          body.addTorque({ x: out[3] - (c[1] * out[2] - c[2] * out[1]), y: out[4] - (c[2] * out[0] - c[0] * out[2]), z: out[5] - (c[0] * out[1] - c[1] * out[0]) }, true);
          body.setAngularDamping(0.3 + 1.6 * out.wet);
          b.touched = true;
        } else body.setAngularDamping(0.5);
        if (b.flat >= 0) lieDown(b);
        b.wet = out.wet;
        b.awake = true;
        if (b.kind === 'car' && !body.isCcdEnabled()) body.enableCcd(true);
      }
      world.step();
      tick++;
      for (const b of list) {
        if (!b.awake || b.retired) continue;
        read(b);
        if ((tick + b.born) % 12 === 0) b.soaked = b.wet > 0.97 ? b.soaked + 1 : 0;
        const raw = Math.hypot(...b.speed);
        if (raw > strain.fastest) Object.assign(strain, { fastest: raw, fastestKind: `${b.kind} at ${b.at.map((one) => one.toFixed(1))}, ${time.toFixed(1)} s` });
        const ground = groundHeight(b.at[0], b.at[2]);
        // Fast flat things can slip through the thin surface of the ground, and would then fall for ever.
        if (b.at[1] < ground - 0.05) {
          strain.rescued++;
          strain.deepest = Math.min(strain.deepest, b.at[1] - ground);
          b.at[1] = ground + 0.1;
          b.speed[1] = 0;
          b.body.setTranslation({ x: b.at[0], y: b.at[1], z: b.at[2] }, true);
          b.body.setLinvel({ x: b.speed[0], y: 0, z: b.speed[2] }, true);
        }
        // Parts are set free inside walls, and the push out of them would otherwise throw them over the roofs.
        // Boats and cars rise with the front only while they sit deep in it, because otherwise they jump a metre out of the water.
        const highest = HEAVIES.has(b.kind) && b.wet > 0.08 ? 2 + 5 * Math.min(1, Math.max(0, b.wet - 0.35) / 0.4) : 2;
        if (b.speed[1] > highest) { b.speed[1] = highest; b.body.setLinvel({ x: b.speed[0], y: highest, z: b.speed[2] }, true); }
        const pace = Math.hypot(...b.speed);
        if (pace > FASTEST) {
          for (let k = 0; k < 3; k++) b.speed[k] *= FASTEST / pace;
          b.body.setLinvel({ x: b.speed[0], y: b.speed[1], z: b.speed[2] }, true);
        }
        const whirl = Math.hypot(...b.spin);
        if (whirl > 4) b.body.setAngvel({ x: b.spin[0] * 4 / whirl, y: b.spin[1] * 4 / whirl, z: b.spin[2] * 4 / whirl }, true);
      }
    },
    touches({ body }) {
      let count = 0;
      for (let k = 0; k < body.numColliders(); k++) {
        const mine = body.collider(k);
        world.contactPairsWith(mine, (other) => world.contactPair(mine, other, (manifold) => { count += manifold.numContacts(); }));
      }
      return count > 0;
    },
    restart() {
      world.free();
      world = R.World.restoreSnapshot(first.saved);
      list.length = 0;
      dropped.clear();
      tick = 0;
      Object.assign(strain, { fastest: 0, fastestKind: '', rescued: 0, deepest: 0 });
    },
    dump() {
      const all = new Float64Array(list.length * 13);
      list.forEach((b, i) => { if (!b.retired) read(b); all.set([...b.at, ...b.turn, ...b.speed, ...b.spin], i * 13); });
      return all.buffer;
    },
  };
}

export function createSampler(dataOf, [nx, nz] = [GRID.nx / 4, GRID.nz / 4], size = 2) {
  const here = { level: 0, depth: 0, u: 0, w: 0, sx: 0, sz: 0 };
  return (x, z) => {
    const data = dataOf();
    if (!data) return null;
    const [fx, fz] = [(x - GRID.x0) / size - 0.5, (z - GRID.z0) / size - 0.5];
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    if (i < 0 || j < 0 || i + 1 >= nx || j + 1 >= nz) return null;
    const [tx, tz] = [fx - i, fz - j];
    let sum = 0;
    let [level, depth, u, w] = [0, 0, 0, 0];
    const k = (j * nx + i) * 4;
    const at = [k, k + 4, k + nx * 4, k + nx * 4 + 4];
    for (let n = 0; n < 4; n++) {
      const d = data[at[n] + 1];
      if (d < 0.03) continue;
      const share = (n % 2 ? tx : 1 - tx) * (n > 1 ? tz : 1 - tz);
      sum += share;
      level += data[at[n]] * share; depth += d * share; u += data[at[n] + 2] * share; w += data[at[n] + 3] * share;
    }
    if (sum < 0.05) return null;
    here.level = level / sum; here.depth = depth / sum; here.u = u / sum; here.w = w / sum;
    const wet = (a, b) => data[at[a] + 1] > 0.1 && data[at[b] + 1] > 0.1;
    here.sx = wet(0, 1) && wet(2, 3) ? ((data[at[1]] - data[at[0]]) * (1 - tz) + (data[at[3]] - data[at[2]]) * tz) / size : 0;
    here.sz = wet(0, 2) && wet(1, 3) ? ((data[at[2]] - data[at[0]]) * (1 - tx) + (data[at[3]] - data[at[1]]) * tx) / size : 0;
    return here;
  };
}
