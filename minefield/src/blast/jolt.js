import { Quaternion, Vector3 } from 'three';
import { CELL, SOD, SQUARES, THICK, centreOf, squareAt } from '../field/layout.js';
import { clamp, hash, mix, smooth } from '../field/noise.js';
import { soilHeight } from '../field/soil-height.js';
import { restOf } from '../play/motion.js';
import { craterAt } from './crater.js';

export const REACH = 0.9;
export const DOWN = 0.4;
export const LIMIT = { lift: 0.08, push: 0.06, tilt: (12 * Math.PI) / 180, overlap: 0.035 };
export const THROWN_FAR = [0.5, 1.5];

const HALF = [SOD / 2, THICK / 2, SOD / 2];
const UP = new Vector3(0, 1, 0);
const EDGE = 2.4;
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

const q = new Quaternion();
const spin = new Quaternion();
const axis = new Vector3();
const corner = new Vector3();

const axesOf = (quaternion) => [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((v) => v.applyQuaternion(quaternion));

export const boxOf = (x, y, z, quaternion) => ({ centre: new Vector3(x, y, z), axes: axesOf(quaternion) });

const between = new Vector3();
const across = new Vector3();

export function depthOf(a, b) {
  if (a.centre.distanceToSquared(b.centre) > 0.62) return 0;
  between.subVectors(b.centre, a.centre);
  let least = Infinity;
  const along = (line) => {
    let reach = 0;
    for (let i = 0; i < 3; i++) reach += HALF[i] * (Math.abs(a.axes[i].dot(line)) + Math.abs(b.axes[i].dot(line)));
    least = Math.min(least, reach - Math.abs(between.dot(line)));
  };
  for (let i = 0; i < 3; i++) {
    along(a.axes[i]);
    along(b.axes[i]);
    for (let j = 0; j < 3; j++) {
      if (across.crossVectors(a.axes[i], b.axes[j]).lengthSq() > 1e-4) along(across.normalize());
    }
    if (least <= 0) return 0;
  }
  return least;
}

const sum = { lift: 0, x: 0, z: 0, tx: 0, tz: 0, twist: 0, bx: 0, bz: 0 };

const capped = (x, z, most) => {
  const length = Math.hypot(x, z);
  return length > most ? most / length : 1;
};

function added(hits, now, held) {
  for (const key of Object.keys(sum)) sum[key] = 0;
  for (const hit of hits) {
    const t = now - hit.at;
    if (t <= 0) continue;
    const u = Math.min(1, t / DOWN);
    const out = smooth(0, 0.6, u);
    const settled = smooth(0, 1, u);
    const swing = u < 1 && !held ? Math.sin(Math.PI * u) : 0;
    // Up fast, down, and once more a little: a thing with weight does not stop dead.
    if (u < 0.75 && !held) sum.lift += hit.up * Math.sin((Math.PI * u) / 0.75);
    else if (u < 1 && !held) sum.lift += hit.up * 0.12 * Math.sin((Math.PI * (u - 0.75)) / 0.25);
    sum.x += hit.x * out;
    sum.z += hit.z * out;
    sum.tx += hit.restX * settled + (hit.peakX - hit.restX) * swing;
    sum.tz += hit.restZ * settled + (hit.peakZ - hit.restZ) * swing;
    sum.twist += hit.twist * out;
    const burnt = smooth(0, 0.12, t);
    sum.bx += hit.burnX * burnt;
    sum.bz += hit.burnZ * burnt;
  }
  sum.lift = Math.min(LIMIT.lift, sum.lift);
  const push = capped(sum.x, sum.z, LIMIT.push);
  sum.x *= push;
  sum.z *= push;
  const tilt = capped(sum.tx, sum.tz, LIMIT.tilt);
  sum.tx *= tilt;
  sum.tz *= tilt;
  const burn = capped(sum.bx, sum.bz, 1);
  sum.bx *= burn;
  sum.bz *= burn;
  return sum;
}

function turnBy(quaternion, tx, tz, twist) {
  const angle = Math.hypot(tx, tz);
  if (angle > 1e-6) quaternion.premultiply(q.setFromAxisAngle(axis.set(tx / angle, 0, tz / angle), angle));
  quaternion.premultiply(q.setFromAxisAngle(UP, twist));
}

function clearOf(position, quaternion, floors) {
  let short = 0;
  for (let i = 0; i < 4; i++) {
    corner.set(CORNERS[i][0] * HALF[0], -HALF[1], CORNERS[i][1] * HALF[2]).applyQuaternion(quaternion);
    short = Math.max(short, floors[i] - position.y - corner.y);
  }
  position.y += short;
}

function jolted(sod, now, position, quaternion) {
  const rest = restOf(sod.square);
  const total = added(sod.hits, now, sod.held);
  position.copy(rest.position);
  quaternion.copy(rest.quaternion);
  position.x += total.x * sod.ease;
  position.z += total.z * sod.ease;
  position.y += total.lift;
  turnBy(quaternion, total.tx, total.tz, total.twist * sod.ease);
  if (sod.floors && now > sod.hits[0].at) clearOf(position, quaternion, sod.floors);
  return total;
}

const at = new Vector3();
const turn = new Quaternion();
const from = new Vector3();
const start = new Quaternion();

export function joltAt(sod, now, into) {
  const thrown = sod.thrown && now > sod.thrown.at ? sod.thrown : null;
  const total = jolted(sod, thrown ? thrown.at : now, at, turn);
  let open = 0;
  let burnX = total.bx;
  let burnZ = total.bz;
  if (thrown) {
    const t = now - thrown.at;
    const u = Math.min(1, t / thrown.duration);
    open = Math.min(1, t / 0.25);
    burnX = thrown.burnX * smooth(0, 0.12, t);
    burnZ = thrown.burnZ * smooth(0, 0.12, t);
    from.copy(at);
    start.copy(turn);
    const end = thrown.position;
    at.lerpVectors(from, end, u);
    at.y = mix(from.y, end.y, u) + 4 * thrown.apex * u * (1 - u);
    turn.slerpQuaternions(start, thrown.quaternion, smooth(0, 1, u));
    if (u < 1) {
      axis.set(end.z - from.z, 0, from.x - end.x).normalize();
      turn.premultiply(spin.setFromAxisAngle(axis, -2 * Math.PI * thrown.turns * u));
    } else if (t - thrown.duration < 0.15) {
      at.y += 0.015 * Math.sin((Math.PI * (t - thrown.duration)) / 0.15);
    }
  }
  into[0] = at.x;
  into[1] = at.y;
  into[2] = at.z;
  into[3] = open;
  into[4] = turn.x;
  into[5] = turn.y;
  into[6] = turn.z;
  into[7] = turn.w;
  into[10] = burnX;
  into[11] = burnZ;
  return into;
}

function hitOn(seed, blast, square) {
  const [x, z] = centreOf(square);
  const far = Math.hypot(x - blast.x, z - blast.z);
  if (far >= REACH || far < 0.01) return null;
  const own = (salt) => hash(seed, square, salt * 100 + blast.square);
  const ax = (x - blast.x) / far;
  const az = (z - blast.z) / far;
  const near = 1 - 0.45 * smooth(CELL, REACH, far);
  const force = near * blast.strength;
  const peak = ((5 + 7 * own(2)) * force * Math.PI) / 180;
  const stays = 0.25 + 0.3 * own(3);
  const skew = (own(4) - 0.5) * 0.9;
  const lx = ax * Math.cos(skew) - az * Math.sin(skew);
  const lz = ax * Math.sin(skew) + az * Math.cos(skew);
  const push = (0.02 + 0.04 * own(5)) * force;
  return {
    at: blast.at + far / 60,
    up: (0.025 + 0.055 * own(1)) * force,
    x: ax * push,
    z: az * push,
    // About the line across the way from the blast, so that the edge towards it is the one that rises.
    peakX: lz * peak,
    peakZ: -lx * peak,
    restX: lz * peak * stays,
    restZ: -lx * peak * stays,
    twist: (own(6) - 0.5) * 0.13 * force,
    burnX: -ax * force,
    burnZ: -az * force,
  };
}

const floorAt = (x, z, blasts) => soilHeight(x, z) + craterAt(x, z, blasts, 1e9, () => 1);

function floorsOf(sod, blasts) {
  jolted({ ...sod, floors: null }, 1e9, at, turn);
  return CORNERS.map(([u, v]) => {
    corner.set(u * HALF[0], -HALF[1], v * HALF[2]).applyQuaternion(turn).add(at);
    const rest = restOf(sod.square);
    const lay = rest.position.y - HALF[1] + corner.set(u * HALF[0], 0, v * HALF[2]).applyQuaternion(rest.quaternion).y;
    corner.set(u * HALF[0], -HALF[1], v * HALF[2]).applyQuaternion(turn).add(at);
    // Because the soil itself already stands a little into many a sod that lies where it grew, which must not lift it.
    return Math.min(lay, floorAt(corner.x, corner.z, blasts));
  });
}

function settle(sod) {
  const position = new Vector3();
  const quaternion = new Quaternion();
  if (sod.thrown) {
    position.copy(sod.thrown.position);
    quaternion.copy(sod.thrown.quaternion);
  } else jolted(sod, 1e9, position, quaternion);
  sod.position = position;
  sod.quaternion = quaternion;
  sod.box = boxOf(position.x, position.y, position.z, quaternion);
}

const restBox = (square) => {
  const { position, quaternion } = restOf(square);
  return boxOf(position.x, position.y, position.z, quaternion);
};

function ease(sods, lying) {
  for (let round = 0; round < 8; round++) {
    let tight = false;
    for (const sod of sods.values()) {
      if (sod.thrown) continue;
      for (const other of lying) {
        if (other === sod.square || sods.get(other)?.thrown) continue;
        if (depthOf(sod.box, sods.get(other)?.box ?? restBox(other)) <= LIMIT.overlap - 0.01) continue;
        tight = true;
        for (const one of [sod, sods.get(other)]) {
          if (!one) continue;
          one.ease = round < 6 ? one.ease * 0.6 : 0;
          settle(one);
        }
      }
    }
    if (!tight) break;
  }
}

const SPOTS = [-0.9, -0.45, 0, 0.45, 0.9];

function layAt(x, z, yaw, blasts, under) {
  const heading = new Quaternion().setFromAxisAngle(UP, yaw);
  const found = [];
  for (const u of SPOTS) {
    for (const v of SPOTS) {
      corner.set(u * HALF[0], 0, v * HALF[2]).applyQuaternion(heading);
      const px = x + corner.x;
      const pz = z + corner.z;
      let height = floorAt(px, pz, blasts);
      for (const { box } of under) {
        const [ex, n, ez] = box.axes;
        const dx = px - box.centre.x;
        const dz = pz - box.centre.z;
        if (Math.abs(dx * ex.x + dz * ex.z) < HALF[0] && Math.abs(dx * ez.x + dz * ez.z) < HALF[2]) height = Math.max(height, box.centre.y + (HALF[1] - n.x * dx - n.z * dz) / n.y);
      }
      found.push({ dx: corner.x, dz: corner.z, height });
    }
  }
  const slope = (key) => clamp(found.reduce((s, f) => s + f[key] * f.height, 0) / found.reduce((s, f) => s + f[key] ** 2, 0), -0.45, 0.45);
  const sx = slope('dx');
  const sz = slope('dz');
  const base = Math.max(...found.map((f) => f.height - sx * f.dx - sz * f.dz)) - 0.015;
  const normal = new Vector3(-sx, 1, -sz).normalize();
  const quaternion = new Quaternion().setFromUnitVectors(UP, normal).multiply(heading);
  const position = new Vector3(x, base + HALF[1] / normal.y, z);
  const deepest = () => {
    const box = boxOf(position.x, position.y, position.z, quaternion);
    return Math.max(0, ...under.map((other) => depthOf(box, other.box)));
  };
  while (deepest() > LIMIT.overlap - 0.008) position.y += 0.005;
  return { position, quaternion };
}

function landingFor(seed, square, blast, { blasts, under, plates, rods, thrownTo, closed }) {
  const own = (salt) => hash(seed, square, salt);
  const [x, z] = centreOf(square);
  const away = Math.atan2(z - blast.z, x - blast.x);
  let best = null;
  for (let k = 0; k < 40; k++) {
    const heading = away + (own(200 + k) - 0.5) * (k < 24 ? 2.6 : 6.2);
    const far = mix(THROWN_FAR[0], THROWN_FAR[1], own(300 + k) ** 1.3);
    const tx = x + Math.cos(heading) * far;
    const tz = z + Math.sin(heading) * far;
    if (Math.abs(tx) > EDGE || Math.abs(tz) > EDGE) continue;
    if (blasts.some((b) => Math.hypot(tx - b.x, tz - b.z) < 0.55)) continue;
    // Because a sod on a plate or through a flag's rod would hide what the board says.
    if (plates.some(([px, pz]) => Math.max(Math.abs(tx - px), Math.abs(tz - pz)) < 0.42)) continue;
    if (rods.some(([px, pz]) => Math.max(Math.abs(tx - px), Math.abs(tz - pz)) < 0.42)) continue;
    const yaw = own(400 + k) * Math.PI * 2;
    let onSods = 0;
    for (const u of SPOTS) for (const v of SPOTS) if (closed(squareAt(tx + u * HALF[0], tz + v * HALF[2]))) onSods++;
    const crowded = thrownTo.filter((other) => Math.hypot(tx - other.x, tz - other.z) < 0.45).length;
    const score = onSods / 25 - crowded + own(500 + k) * 0.3;
    if (!best || score > best.score) best = { score, x: tx, z: tz, yaw };
  }
  if (!best) return null;
  return layAt(best.x, best.z, best.yaw, blasts, under);
}

export function joltPlan({ seed, blasts, lying, flagged = () => false, numbered = () => false }) {
  const squares = Array.from({ length: SQUARES }, (_, i) => i);
  const there = squares.filter(lying);
  const sods = new Map();
  for (const square of there) {
    const hits = blasts.map((blast) => hitOn(seed, blast, square)).filter(Boolean);
    if (hits.length) sods.set(square, { square, hits: hits.sort((a, b) => a.at - b.at), ease: 1, floors: null, thrown: null });
  }

  const leaving = new Map();
  for (const blast of blasts) {
    const near = there.filter((square) => sods.has(square) && !flagged(square) && !leaving.has(square) && hitOn(seed, blast, square));
    near.sort((a, b) => hash(seed, a, 600 + blast.square) - hash(seed, b, 600 + blast.square));
    const count = 1 + (hash(seed, blast.square, 601) < 0.5 ? 1 : 0);
    for (const square of near.slice(0, count)) leaving.set(square, blast);
  }

  for (const sod of sods.values()) {
    sod.floors = floorsOf(sod, blasts);
    settle(sod);
  }

  const under = there.filter((square) => !leaving.has(square)).map((square) => ({ square, box: sods.get(square)?.box ?? restBox(square) }));
  const context = {
    blasts,
    under,
    plates: squares.filter(numbered).map(centreOf),
    rods: there.filter(flagged).map(centreOf),
    thrownTo: [],
    closed: (square) => under.some((one) => one.square === square),
  };
  for (const [square, blast] of leaving) {
    const landing = landingFor(seed, square, blast, context);
    if (!landing) continue;
    const sod = sods.get(square);
    const hit = hitOn(seed, blast, square);
    const flat = Math.hypot(landing.position.x - restOf(square).position.x, landing.position.z - restOf(square).position.z);
    sod.thrown = {
      ...landing,
      at: hit.at,
      duration: 0.5 + 0.25 * Math.min(1, flat / THROWN_FAR[1]) + 0.08 * hash(seed, square, 602),
      apex: 0.3 + 0.4 * hash(seed, square, 603),
      turns: hash(seed, square, 604) < 0.5 ? 1 : 0,
      burnX: hit.burnX,
      burnZ: hit.burnZ,
    };
    settle(sod);
    context.under.push({ square: null, box: sod.box });
    context.thrownTo.push(landing.position);
  }
  // A sod with another lying on it cannot jump, or it would jump into that one.
  for (const sod of sods.values()) {
    sod.held = !sod.thrown && context.thrownTo.some((spot) => {
      const [x, z] = centreOf(sod.square);
      return Math.abs(spot.x - x) < 0.62 && Math.abs(spot.z - z) < 0.62;
    });
  }
  // One that found no place to fly to stays, and is part of what the others must give way to.
  ease(sods, there);
  return sods;
}
