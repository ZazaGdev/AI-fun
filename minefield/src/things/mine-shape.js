import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Matrix4, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash, wave } from '../field/noise.js';

export const BALL = 0.14;
export const [PAINT, LEAD, STUD, WELD] = [0, 1, 2, 3];

const RAD = Math.PI / 180;
// Azimuth (90 looks at the player) and angle from the top. Three stand clear, two are half in the soil, three are under it.
export const HORNS = [[185, 52], [355, 52], [272, 50], [40, 89], [160, 90], [92, 126], [222, 121], [318, 123]];
export const CLEAR = 3;
export const HORN = { long: 0.049, collar: 0.036, cap: 0.0195 };
export const BELT = { lat: 14, half: 0.0165 };
export const WELD_AT = 120;
export const EYE = { az: 62, down: 44, boss: 0.022 };

export const direction = (az, down) => new Vector3(Math.cos(az * RAD) * Math.sin(down * RAD), Math.cos(down * RAD), Math.sin(az * RAD) * Math.sin(down * RAD));

// Across and down the ball as the baked texture is laid: SphereGeometry's own numbers, with the top at v = 0.
export const ROUND = 2 * Math.PI * BALL;
export const OVER = Math.PI * BALL;

function geometry(position, normal, mine, index) {
  const made = new BufferGeometry();
  made.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  made.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  made.setAttribute('aMine', new BufferAttribute(new Float32Array(mine), 4));
  made.setIndex(index);
  return made;
}

function axes(axis) {
  const side = new Vector3(0, 1, 0).cross(axis);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  return [side, new Vector3().crossVectors(axis, side)];
}

function turned({ from, axis, profile, around, kind, uv, smoothly = false, dent = 0 }) {
  const position = [];
  const normal = [];
  const mine = [];
  const index = [];
  const [a, b] = axes(axis);
  const slope = (i) => {
    const [r0, h0] = profile[i];
    const [r1, h1] = profile[i + 1];
    const long = Math.hypot(r1 - r0, h1 - h0) || 1;
    return [(h1 - h0) / long, (r0 - r1) / long];
  };
  for (let i = 0; i < profile.length - 1; i++) {
    const first = position.length / 3;
    for (const end of [i, i + 1]) {
      const [radius, high, worn] = profile[end];
      let [out, up] = slope(i);
      const other = end === i ? i - 1 : i + 1;
      if (smoothly && other >= 0 && other < profile.length - 1) {
        const [o2, u2] = slope(other);
        const long = Math.hypot(out + o2, up + u2) || 1;
        [out, up] = [(out + o2) / long, (up + u2) / long];
      }
      for (let k = 0; k <= around; k++) {
        const angle = (k / around) * Math.PI * 2;
        const radial = a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
        const bumped = radius * (1 + dent * wave(Math.cos(angle) * 2.4 + uv[0] * 40, high * 190 + Math.sin(angle) * 2.4, 401));
        const p = from.clone().addScaledVector(radial, bumped).addScaledVector(axis, high);
        position.push(p.x, p.y, p.z);
        const n = radial.clone().multiplyScalar(out).addScaledVector(axis, up);
        normal.push(n.x, n.y, n.z);
        mine.push(uv[0] + (angle * Math.max(radius, 0.008)) / ROUND, uv[1] + (high + radius * 0.4) / OVER, kind, worn);
      }
    }
    for (let k = 0; k < around; k++) {
      const [p, q, r, s] = [first + k, first + k + 1, first + around + 1 + k + 1, first + around + 1 + k];
      index.push(p, q, r, p, r, s);
    }
  }
  return geometry(position, normal, mine, index);
}

function shell() {
  const sphere = new SphereGeometry(BALL, 72, 48);
  const { uv, position } = sphere.attributes;
  const mine = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) mine.set([uv.getX(i), 1 - uv.getY(i), PAINT, 0], i * 4);
  sphere.deleteAttribute('uv');
  sphere.setAttribute('aMine', new BufferAttribute(mine, 4));
  return sphere;
}

function own(part, kind, worn, uv) {
  const { position } = part.attributes;
  const mine = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    mine.set([uv[0] + (position.getX(i) + position.getZ(i) * 0.7) / ROUND, uv[1] + (position.getY(i) + position.getZ(i) * 0.3) / OVER, kind, worn], i * 4);
  }
  part.deleteAttribute('uv');
  part.setAttribute('aMine', new BufferAttribute(mine, 4));
  return part;
}

function horn(k, [az, down]) {
  const axis = direction(az, down);
  const from = axis.clone().multiplyScalar(BALL);
  const uv = [hash(k, 1, 411), 0.15 + hash(k, 2, 411) * 0.5];
  const parts = [
    turned({ from, axis, around: 24, kind: PAINT, uv, profile: [[HORN.collar, -0.008, 0.3], [HORN.collar, 0.007, 0.9], [HORN.collar - 0.003, 0.0105, 1], [0.0235, 0.0105, 0.2]] }),
    turned({ from, axis, around: 20, kind: PAINT, uv, profile: [[0.0235, 0.0105, 0.1], [0.0215, 0.022, 0.7]] }),
    turned({ from, axis, around: 24, kind: LEAD, uv, smoothly: true, dent: 0.07, profile: [[0.0215, 0.021, 0.4], [HORN.cap, 0.0235, 0.6], [HORN.cap - 0.0012, 0.04, 0.3], [HORN.cap - 0.0042, 0.046, 0.6], [0.0085, HORN.long - 0.0008, 0.2], [0, HORN.long, 0]] }),
  ];
  const [a, b] = axes(axis);
  for (let j = 0; j < 6; j++) {
    const angle = ((j + hash(k, 3, 411)) / 6) * Math.PI * 2;
    const at = from.clone().addScaledVector(a, Math.cos(angle) * 0.0292).addScaledVector(b, Math.sin(angle) * 0.0292).addScaledVector(axis, 0.0095);
    parts.push(turned({ from: at, axis, around: 6, kind: STUD, uv: [uv[0] + j * 0.07, uv[1]], profile: [[0.0047, 0, 0.3], [0.0045, 0.0052, 0.9], [0, 0.0062, 0.7]] }));
  }
  return parts;
}

function belt() {
  const AROUND = 128;
  const position = [];
  const mine = [];
  const index = [];
  const { lat, half } = BELT;
  // [along the meridian from the middle, out from the ball, how worn]
  const profile = [[-half - 0.001, -0.001, 0], [-half + 0.001, 0.0072, 1], [-0.0022, 0.0082, 0.7], [-0.0012, 0.003, 0], [0.0012, 0.003, 0], [0.0022, 0.0082, 0.7], [half - 0.001, 0.0072, 1], [half + 0.001, -0.001, 0]];
  for (let i = 0; i < profile.length - 1; i++) {
    const first = position.length / 3;
    for (const [along, out, worn] of [profile[i], profile[i + 1]]) {
      const angle = lat * RAD + along / BALL;
      for (let k = 0; k <= AROUND; k++) {
        const round = (k / AROUND) * Math.PI * 2;
        const r = (BALL + out) * Math.cos(angle);
        position.push(Math.cos(round) * r, (BALL + out) * Math.sin(angle), Math.sin(round) * r);
        mine.push((round * BALL) / ROUND + 0.31, 0.5 - (lat * RAD * BALL + along) / OVER, PAINT, worn);
      }
    }
    for (let k = 0; k < AROUND; k++) {
      const [p, q, r, s] = [first + k, first + k + 1, first + AROUND + 1 + k + 1, first + AROUND + 1 + k];
      index.push(p, s, r, p, r, q);
    }
  }
  const made = geometry(position, position.map(() => 0), mine, index);
  made.computeVertexNormals();
  return made;
}

function studs() {
  const parts = [];
  for (const [row, lat] of [[0, BELT.lat - 3.5], [1, BELT.lat + 3.5]]) {
    for (let k = 0; k < 22; k++) {
      const az = ((k + row * 0.5) / 22) * 360;
      const axis = direction(az, 90 - lat);
      parts.push(turned({ from: axis.clone().multiplyScalar(BALL + 0.0072), axis, around: 9, kind: STUD, smoothly: true, uv: [hash(k, row, 421), 0.3 + hash(k, row, 422) * 0.3], profile: [[0.0068, 0, 0.1], [0.0062, 0.003, 0.4], [0.0038, 0.0048, 0.9], [0, 0.0055, 1]] }));
    }
  }
  return parts;
}

function weld() {
  const STEPS = 150;
  const ACROSS = 8;
  const position = [];
  const mine = [];
  const index = [];
  const side = direction(WELD_AT + 90, 90);
  for (let i = 0; i <= STEPS; i++) {
    const down = -118 + (236 * i) / STEPS;
    const out = direction(down < 0 ? WELD_AT + 180 : WELD_AT, Math.abs(down));
    const along = down * RAD * BALL;
    const thick = 0.0033 * (1 + 0.1 * Math.sin((along / 0.008) * Math.PI * 2 + 3 * wave(along * 70, 1, 433)) + 0.35 * wave(along * 170, 3, 431));
    const sway = 0.0013 * wave(along * 45, 9, 432);
    for (let k = 0; k <= ACROSS; k++) {
      const turn = -1.9 + (3.8 * k) / ACROSS;
      const p = out.clone().multiplyScalar(BALL - 0.0006 + Math.cos(turn) * thick).addScaledVector(side, Math.sin(turn) * thick * 1.35 + sway);
      position.push(p.x, p.y, p.z);
      mine.push(along / ROUND + 0.6, 0.35 + (turn * thick) / OVER, WELD, 0.4 * Math.cos(turn) + 0.3);
    }
  }
  for (let i = 0; i < STEPS; i++) {
    for (let k = 0; k < ACROSS; k++) {
      const a = i * (ACROSS + 1) + k;
      const [b, c, d] = [a + 1, a + ACROSS + 2, a + ACROSS + 1];
      index.push(a, c, b, a, d, c);
    }
  }
  const made = geometry(position, position.map(() => 0), mine, index);
  made.computeVertexNormals();
  return made;
}

function eye() {
  const axis = direction(EYE.az, EYE.down);
  const from = axis.clone().multiplyScalar(BALL);
  // Turned towards the player, because seen edge on the ring reads as a hook.
  const a = axes(axis)[0].applyAxisAngle(axis, 40 * RAD);
  const ring = new TorusGeometry(0.0165, 0.0055, 10, 24);
  const stand = new Matrix4().makeBasis(a, axis, new Vector3().crossVectors(a, axis));
  stand.setPosition(from.clone().addScaledVector(axis, 0.02));
  ring.applyMatrix4(stand);
  return [
    turned({ from, axis, around: 20, kind: PAINT, uv: [0.77, 0.4], profile: [[EYE.boss, -0.006, 0.2], [EYE.boss, 0.0055, 0.9], [EYE.boss - 0.006, 0.009, 0.5], [0, 0.009, 0]] }),
    own(ring, PAINT, 0.55, [0.2, 0.4]),
  ];
}

export function mineGeometry() {
  return mergeGeometries([shell(), belt(), weld(), ...studs(), ...eye(), ...HORNS.flatMap((place, k) => horn(k, place))]);
}

// The tip of each horn, for the tests.
export const tipOf = (k) => direction(...HORNS[k]).multiplyScalar(BALL + HORN.long);

export function clodGeometry() {
  const base = new IcosahedronGeometry(1, 2);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const made = mergeVertices(base);
  const { position } = made.attributes;
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i);
    const lumpy = 1 + wave(p.x * 1.7 + p.z, p.y * 1.7, 441) * 0.55 + wave(p.x * 4 - p.y, p.z * 4, 442) * 0.45;
    p.multiplyScalar(lumpy);
    position.setXYZ(i, p.x, p.y * 0.55, p.z);
  }
  made.computeVertexNormals();
  return made;
}
