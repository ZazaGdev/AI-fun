import { BufferAttribute, BufferGeometry, Vector3 } from 'three/webgpu';
import { createRandom } from '../rules/random.js';

const UP = new Vector3(0, 1, 0);

function builder() {
  const positions = [];
  const colours = [];
  const indices = [];
  const add = (points, colour) => {
    const from = positions.length / 3;
    for (const p of points) {
      positions.push(p.x, p.y, p.z);
      colours.push(...colour);
    }
    for (let i = 1; i < points.length - 1; i++) indices.push(from, from + i, from + i + 1);
  };
  const finish = () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('aColour', new BufferAttribute(new Float32Array(colours), 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };
  return { add, finish };
}

const at = (x, y, z) => new Vector3(x, y, z);

// Two crossed ribbons, so that a stalk is seen from every side.
function stalk(shape, points, width, colour) {
  for (let i = 0; i < points.length - 1; i++) {
    for (const side of [at(width / 2, 0, 0), at(0, 0, width / 2)]) {
      shape.add([points[i].clone().sub(side), points[i].clone().add(side), points[i + 1].clone().add(side), points[i + 1].clone().sub(side)], colour);
    }
  }
}

function petal(shape, centre, angle, length, width, lift, colour) {
  const out = at(Math.cos(angle), 0, Math.sin(angle));
  const side = at(-out.z, 0, out.x).multiplyScalar(width / 2);
  const mid = centre.clone().addScaledVector(out, length * 0.6).addScaledVector(UP, lift * 0.5);
  shape.add([
    centre.clone(),
    mid.clone().sub(side),
    centre.clone().addScaledVector(out, length).addScaledVector(UP, lift),
    mid.clone().add(side),
  ], colour);
}

export function clover() {
  const shape = builder();
  const top = at(0.002, 0.034, 0.001);
  stalk(shape, [at(0, 0, 0), top], 0.0012, [0.035, 0.07, 0.022]);
  for (let k = 0; k < 3; k++) {
    const angle = (k * Math.PI * 2) / 3;
    const out = at(Math.cos(angle), 0, Math.sin(angle));
    const side = at(-out.z, 0, out.x);
    const point = (along, across, lift) => top.clone().addScaledVector(out, along).addScaledVector(side, across).addScaledVector(UP, lift);
    shape.add([top, point(0.007, -0.0062, 0.0015), point(0.0125, -0.004, 0.0028), point(0.0108, 0, 0.0016), point(0.0125, 0.004, 0.0028), point(0.007, 0.0062, 0.0015)], [0.052, 0.13, 0.038]);
    shape.add([point(0.0042, -0.0032, 0.0012), point(0.0085, 0, 0.002), point(0.0042, 0.0032, 0.0012), point(0.0058, 0, 0.0017)], [0.15, 0.23, 0.11]);
  }
  return shape.finish();
}

export function daisy() {
  const shape = builder();
  const top = at(0.004, 0.066, 0.002);
  stalk(shape, [at(0, 0, 0), at(0.001, 0.035, 0), top], 0.0016, [0.07, 0.11, 0.035]);
  const random = createRandom(31);
  for (let k = 0; k < 19; k++) petal(shape, top, (k / 19) * Math.PI * 2 + random() * 0.2, 0.0125 + random() * 0.004, 0.0038, 0.001 + random() * 0.003, [0.78, 0.77, 0.7]);
  const heart = top.clone().setY(top.y + 0.0025);
  for (let k = 0; k < 9; k++) petal(shape, heart, (k / 9) * Math.PI * 2, 0.0052, 0.004, -0.0022, [0.62, 0.36, 0.015]);
  return shape.finish();
}

export function dandelion() {
  const shape = builder();
  const top = at(-0.005, 0.078, 0.003);
  stalk(shape, [at(0, 0, 0), at(-0.001, 0.042, 0.001), top], 0.0022, [0.13, 0.13, 0.05]);
  const random = createRandom(37);
  for (const [count, length, lift] of [[22, 0.019, 0.001], [18, 0.014, 0.005], [10, 0.008, 0.007]]) {
    for (let k = 0; k < count; k++) petal(shape, top, random() * Math.PI * 2, length * (0.8 + random() * 0.4), 0.0028, lift + random() * 0.002, [0.72, 0.46 + random() * 0.06, 0.012]);
  }
  return shape.finish();
}

export function puff() {
  const shape = builder();
  const top = at(0.006, 0.11, -0.002);
  stalk(shape, [at(0, 0, 0), at(0.002, 0.06, 0), top], 0.0018, [0.13, 0.12, 0.055]);
  const random = createRandom(41);
  for (let k = 0; k < 90; k++) {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const flat = Math.sqrt(1 - y * y);
    const tip = top.clone().add(at(Math.cos(angle) * flat, y, Math.sin(angle) * flat).multiplyScalar(0.018));
    const side = at(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(0.0022);
    shape.add([top, tip.clone().add(side), tip.clone().sub(side)], [0.55, 0.53, 0.47]);
  }
  return shape.finish();
}

export function seedHead(seed) {
  const shape = builder();
  const random = createRandom(seed);
  const bend = 0.02 + random() * 0.04;
  const stem = (t) => at(bend * t * t, 0.2 * t - 0.014 * t * t * t, 0.008 * t * t);
  stalk(shape, [0, 0.35, 0.65, 0.85, 1].map(stem), 0.0017, [0.3, 0.22, 0.09]);
  for (let k = 0; k < 22; k++) {
    const t = 0.72 + 0.28 * (k / 21);
    const from = stem(t);
    const angle = random() * Math.PI * 2;
    const tip = from.clone().add(at(Math.cos(angle) * 0.006 + 0.002, 0.008 + random() * 0.008, Math.sin(angle) * 0.006));
    const side = at(-Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(0.0017);
    const mid = from.clone().lerp(tip, 0.55);
    const tone = 0.8 + random() * 0.5;
    shape.add([from, mid.clone().add(side), tip, mid.clone().sub(side)], [0.42 * tone, 0.3 * tone, 0.11 * tone]);
  }
  return shape.finish();
}

export function dryStalk() {
  const shape = builder();
  const points = [at(0, 0, 0), at(0.012, 0.055, 0.004), at(0.021, 0.1, 0.012), at(0.048, 0.125, 0.015)];
  stalk(shape, points, 0.0022, [0.21, 0.14, 0.065]);
  stalk(shape, [points[2], at(0.012, 0.135, 0.02)], 0.0016, [0.19, 0.125, 0.06]);
  return shape.finish();
}

export function deadLeaf() {
  const shape = builder();
  const outline = [[-0.028, 0], [-0.016, 0.011], [0, 0.014], [0.016, 0.01], [0.03, 0], [0.015, -0.011], [-0.002, -0.014], [-0.018, -0.009]];
  const centre = at(0, 0.004, 0);
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    const tone = 0.85 + 0.3 * (i % 2);
    shape.add([centre, at(bx, 0.004 + Math.abs(bz) * 0.55, bz), at(ax, 0.004 + Math.abs(az) * 0.55, az)], [0.24 * tone, 0.125 * tone, 0.035 * tone]);
  }
  stalk(shape, [at(-0.028, 0.004, 0), at(-0.042, 0.006, 0.003)], 0.0014, [0.12, 0.07, 0.025]);
  return shape.finish();
}
