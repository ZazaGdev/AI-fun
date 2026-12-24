import { CanvasTexture, DoubleSide, LinearMipmapLinearFilter, MeshStandardNodeMaterial, SRGBColorSpace } from 'three/webgpu';
import { attribute, cameraPosition, float, max, mix, normalize, positionWorld, sin, smoothstep, step, texture, transformNormalToView, uniform, varying, vec3, dot } from 'three/tsl';
import { STREET_HALF, STREET_STEP, groundHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { gridUv } from '../materials/ground-material.js';
import { weathered } from '../materials/weather.js';
import { createWriter, unit } from './writer.js';

const SIZE = 512;

function leafPicture() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const c = canvas.getContext('2d');
  const random = randomFrom(9);
  c.fillStyle = 'rgba(48,62,24,0)';
  c.fillRect(0, 0, SIZE, SIZE);
  for (let k = 0; k < 620; k++) {
    const [a, r] = [random() * 6.283, Math.sqrt(random()) * SIZE * 0.42];
    const [x, y] = [SIZE / 2 + Math.cos(a) * r, SIZE / 2 + Math.sin(a) * r];
    const g = 0.55 + random() * 0.6;
    c.save();
    c.translate(x, y);
    c.rotate(random() * 6.283);
    c.fillStyle = `rgb(${Math.round(74 * g)},${Math.round(96 * g)},${Math.round(38 * g)})`;
    c.beginPath();
    c.ellipse(0, 0, 13 + random() * 6, 5 + random() * 3, 0, 0, 7);
    c.fill();
    c.restore();
  }
  const made = new CanvasTexture(canvas);
  Object.assign(made, { colorSpace: SRGBColorSpace, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4 });
  return made;
}

export function createLeafMaterial(fields, pieces, sky) {
  const material = new MeshStandardNodeMaterial();
  material.side = DoubleSide;
  const [now, before] = [uniform(0), uniform(0)];
  const nodes = pieces.nodes();
  const extra = attribute('extra', 'vec4');
  const { dress } = fields;
  material.positionNode = nodes.position((p, was) => {
    const t = was ? before : now;
    const flow = texture(dress.flow, gridUv(nodes.root.xz), 0).toVar();
    const push = flow.zw.mul(smoothstep(0.1, 1.5, flow.y)).mul(0.16).mul(step(-10, flow.x)).clamp(-1.1, 1.1);
    const wind = sin(t.mul(1.3).add(p.x.mul(0.35)).add(p.z.mul(0.27))).mul(0.5).add(sin(t.mul(3.7).add(p.x.mul(1.3)).add(p.y)).mul(0.22)).add(0.35);
    const flutter = sin(t.mul(7.3).add(p.x.mul(4.1)).add(p.z.mul(5.3))).mul(0.025);
    const move = vec3(wind.mul(0.1), flutter, wind.mul(0.05)).mul(extra.z);
    return p.add(move).add(vec3(push.x, 0, push.y).mul(smoothstep(0, 5, extra.w)).mul(extra.w.mul(0.4)));
  });
  const spot = varying(extra.xy);
  const look = varying(attribute('look', 'vec4'));
  const picture = texture(leafPicture(), spot);
  const plain = step(spot.x, -0.5);
  material.alphaTest = 0.45;
  material.opacityNode = max(picture.a, plain);
  const n0 = normalize(nodes.normal);
  const p = positionWorld;
  const eye = normalize(cameraPosition.sub(p));
  const n = n0.mul(step(0, dot(n0, eye)).mul(2).sub(1)).toVar();
  const paint = look.rgb.mul(look.rgb);
  const seen = mix(picture.rgb.mul(paint).mul(2.1), paint, plain).mul(nodes.seed.mul(0.35).add(0.8));
  const got = weathered(fields, { p, n: vec3(0), color: seen, rough: float(0.55), reach: 0 });
  const through = max(0, dot(n, sky.sunNode).negate()).mul(max(0, dot(eye.negate(), sky.sunNode)).mul(0.7).add(0.3));
  material.colorNode = got.color;
  material.emissiveNode = got.color.mul(vec3(1.25, 1.25, 0.5)).mul(through.mul(sky.sunLight * 0.11)).mul(nodes.shade);
  material.roughnessNode = got.rough;
  material.aoNode = nodes.shade;
  material.normalNode = transformNormalToView(normalize(n.add(vec3(0, 0.35, 0))));
  return { material, update(time) { before.value = now.value; now.value = time; } };
}

function palm(random, tall, bend) {
  const leaves = createWriter({ instanced: true, extra: 4 });
  const middle = [0, tall / 2, 0];
  const at = (t) => [bend * t * t, tall * t, bend * 0.35 * Math.sin(t * 2)];
  leaves.set({ middle });
  const rows = Math.round(tall * 9);
  {
    leaves.set({ color: [0.135, 0.108, 0.08], shade: 0.9 });
    leaves.sheet((s, t) => {
      const c = at(t);
      const step1 = (t * rows) % 1;
      const r = (0.2 - 0.075 * t + 0.13 * Math.exp(-t * 16)) * (0.93 + 0.13 * step1);
      return [c[0] + Math.cos(-s * 6.283) * r, c[1], c[2] + Math.sin(-s * 6.283) * r];
    }, 11, rows * 2, { values: (s, t) => [-1, 0, t * t * 0.5, t * tall] });
  }
  const crown = at(1);
  const fronds = 24;
  for (let k = 0; k < fronds; k++) {
    const a = k * 2.399 + random() * 0.3;
    const age = k / fronds;
    const lift = 1.15 - age * 1.75 + (random() - 0.5) * 0.2;
    const long = 2.5 + random() * 0.8 - Math.abs(age - 0.5) * 0.7;
    const dry = age > 0.9;
    const green = dry ? [0.22, 0.15, 0.07] : [0.085 + random() * 0.03, 0.14 + random() * 0.035, 0.035];
    const rib = [];
    let [out, up, angle] = [0.05, 0, lift];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      rib.push([crown[0] + Math.cos(a) * out, crown[1] + up, crown[2] + Math.sin(a) * out]);
      out += Math.cos(angle) * (long / steps);
      up += Math.sin(angle) * (long / steps);
      angle = Math.max(-1.45, angle - (0.055 + 0.012 * i) * (1 + age * 0.4));
    }
    const side = [-Math.sin(a), 0, Math.cos(a)];
    leaves.set({ color: green, shade: 0.85 });
    const value = (t) => [-1, 0, 0.5 + t * 1.6, tall];
    for (let i = 0; i < steps; i++) {
      const [p, q] = [rib[i], rib[i + 1]];
      const w = 0.02 * (1 - i / steps) + 0.004;
      leaves.quad([[p[0] - side[0] * w, p[1], p[2] - side[2] * w], [p[0] + side[0] * w, p[1], p[2] + side[2] * w], [q[0] + side[0] * w, q[1], q[2] + side[2] * w], [q[0] - side[0] * w, q[1], q[2] - side[2] * w]], [0, 1, 0], null, Array(4).fill(value(i / steps)));
      if (i < 2) continue;
      const along = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      for (const s of [-1, 1]) for (let j = 0; j < 3; j++) {
        const t = (i + j / 3) / steps;
        const from = [0, 1, 2].map((c) => p[c] + ((q[c] - p[c]) * j) / 3);
        const size = 0.62 * Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 0.55 * (0.85 + random() * 0.3);
        const droop = 0.42 + random() * 0.4 + age * 0.35;
        const way = unit([side[0] * s + along[0] * 0.75, along[1] * 0.6 - droop * 0.55, side[2] * s + along[2] * 0.75]);
        const tip = [0, 1, 2].map((c) => from[c] + way[c] * size - (c === 1 ? size * size * droop * 0.7 : 0));
        const mid = [0, 1, 2].map((c) => from[c] + way[c] * size * 0.5 - (c === 1 ? size * 0.03 : 0));
        const [h, normal] = [0.02, unit([-way[0] * 0.3, 1, -way[2] * 0.3])];
        const [v0, v1, v2] = [value(t), value(t + 0.25), value(t + 0.6)];
        const ids = [[from, -h, v0], [from, h, v0], [mid, h * 1.15, v1], [mid, -h * 1.15, v1], [tip, 0, v2]].map(([m, d, v]) => leaves.point([m[0] + along[0] * d, m[1] + along[1] * d, m[2] + along[2] * d], normal, 0.6 + 0.4 * t, v));
        leaves.triangle(ids[0], ids[1], ids[2]);
        leaves.triangle(ids[0], ids[2], ids[3]);
        leaves.triangle(ids[3], ids[2], ids[4]);
      }
    }
  }
  return leaves.geometry();
}

function cards(w, random, count, [cx, cy, cz], [rx, ry, rz], size, color, tall) {
  for (let k = 0; k < count; k++) {
    const d = unit([random() - 0.5, (random() - 0.42) * 0.9, random() - 0.5]);
    const r = 0.45 + 0.55 * Math.sqrt(random());
    const c = [cx + d[0] * rx * r, cy + d[1] * ry * r, cz + d[2] * rz * r];
    const a = unit([random() - 0.5, (random() - 0.5) * 0.7, random() - 0.5]);
    const b = unit([a[1] * d[2] - a[2] * d[1] + 0.01, a[2] * d[0] - a[0] * d[2], a[0] * d[1] - a[1] * d[0]]);
    const s = size * (0.7 + random() * 0.6);
    const light = 0.35 + 0.65 * r * (0.55 + 0.45 * Math.max(0, d[1] + 0.4));
    w.set({ color: color.map((v) => v * (0.8 + random() * 0.4)), shade: light });
    w.quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [0, 1, 2].map((i) => c[i] + (a[i] * p + b[i] * q) * s)), d, null, [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [u, v, 0.3 + (c[1] / tall) * 0.8, Math.max(0, c[1])]));
  }
}

function tree(random, tall, count) {
  const w = createWriter({ instanced: true, extra: 4 });
  w.set({ middle: [0, tall / 2, 0], color: [0.16, 0.125, 0.095], shade: 0.9 });
  const limb = (a, b, r0, r1) => w.sheet((s, t) => [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * t + (c === 0 ? Math.cos(-s * 6.283) : c === 2 ? Math.sin(-s * 6.283) : 0) * (r0 + (r1 - r0) * t) + (c === 0 ? 0.08 * Math.sin(t * 4) : 0)), 7, 5, { values: (s, t) => [-1, 0, 0.1, a[1] + (b[1] - a[1]) * t] });
  limb([0, -0.1, 0], [0.08, tall * 0.5, 0.05], 0.15, 0.1);
  for (let k = 0; k < 5; k++) { const a = k * 1.3 + random(); limb([0.05, tall * (0.36 + k * 0.03), 0.03], [Math.cos(a) * tall * 0.22, tall * (0.62 + random() * 0.16), Math.sin(a) * tall * 0.22], 0.07, 0.025); }
  cards(w, random, count, [0, tall * 0.7, 0], [tall * 0.33, tall * 0.3, tall * 0.33], tall * 0.085, [0.5, 0.52, 0.42], tall);
  return w.geometry();
}

function bush(random, size, count, leaf, color) {
  const w = createWriter({ instanced: true, extra: 4 });
  w.set({ middle: [0, size[1] / 2, 0] });
  cards(w, random, count, [0, size[1] * 0.55, 0], [size[0] / 2, size[1] / 2, size[2] / 2], leaf, color, size[1]);
  return w.geometry();
}

function grass(random) {
  const w = createWriter({ instanced: true, extra: 4 });
  w.set({ middle: [0, 0.3, 0] });
  for (let k = 0; k < 90; k++) {
    const [a, r, h] = [random() * 6.283, Math.sqrt(random()) * 0.42, 0.3 + random() * 0.42];
    const [x, z, dx, dz] = [Math.cos(a) * r, Math.sin(a) * r, Math.cos(a + random() - 0.5) * h * 0.55, Math.sin(a + random() - 0.5) * h * 0.55];
    w.set({ color: [0.2 + random() * 0.1, 0.21 + random() * 0.07, 0.085], shade: 0.8 });
    const row = (t, half) => [-1, 1].map((s) => w.point([x + dx * t * t - dz * s * half / h, h * t * (1 - 0.18 * t), z + dz * t * t + dx * s * half / h], unit([-dx, 0.7, -dz]), 0.4 + 0.6 * t, [-1, 0, t * 1.2, h * t]));
    const [p, q, s] = [row(0, 0.006), row(0.55, 0.005), row(1, 0.001)];
    for (const [m, n] of [[p, q], [q, s]]) { w.triangle(m[0], m[1], n[1]); w.triangle(m[0], n[1], n[0]); }
  }
  return w.geometry();
}

export function createPlants({ pieces, fields, herd, buildings }, { sky, places }) {
  const random = randomFrom(33);
  const { material, update } = createLeafMaterial(fields, pieces, sky);
  const plant = (geometry, size, mass, options) => {
    const flock = herd({ near: [geometry], materials: [material], change: 1e9, reach: 520, ...options });
    return (x, z, up = 0, kind = 'tree') => flock.add({ kind, at: [x, groundHeight(x, z) + size[1] / 2 + up, z], size, mass, yaw: random() * 6.283 });
  };
  const free = (x, z, room) => !buildings.some((b) => x > b.x0 - room && x < b.x1 + room && z > b.z0 - room && z < b.z1 + room);
  const palms = [[6.8, 0.9], [8, 1.5], [7.3, -0.5]].map(([tall, bend]) => plant(palm(random, tall, bend), [1.2, tall, 1.2], 420));
  for (let z = -116, k = 0; z < 120; z += 9.5, k++) if (free(64.3, z, 1.2)) palms[k % 3](64.3 + (random() - 0.5) * 0.3, z, 0, 'palm');
  const trees = [[5.4, 420], [6.6, 520]].map(([tall, count]) => plant(tree(random, tall, count), [1, tall, 1], 380));
  for (let k = -2; k <= 2; k++) for (const [x, side] of [[95, -1], [121, -1], [106, 1], [141, 1], [158, -1], [176, 1]]) if (free(x, k * STREET_STEP + side * (STREET_HALF + 0.9), 0.4)) trees[(k + 2 + side) & 1](x + random() * 2, k * STREET_STEP + side * (STREET_HALF + 0.9));
  const yard = [plant(bush(random, [1.9, 1.5, 1.9], 110, 0.24, [0.42, 0.5, 0.34]), [1.8, 1.5, 1.8], 40, { reach: 260 }), plant(tree(random, 4.2, 260), [1, 4.2, 1], 160)];
  for (let k = 0; k < 420; k++) {
    const [x, z] = [84 + random() * 300, -280 + random() * 560];
    if (free(x, z, 0.9) && groundHeight(x, z) > groundHeight(x, z + 0.01) - 1 && Math.abs(z - Math.round(z / STREET_STEP) * STREET_STEP) > 7 && ![134, 194, 254, 314, 374].some((c) => Math.abs(x - c) < 6.5)) yard[k % 3 ? 0 : 1](x, z, 0, 'bush');
  }
  const pot = plant(bush(random, [0.85, 0.8, 0.85], 60, 0.13, [0.5, 0.56, 0.36]), [0.8, 0.8, 0.8], 6, { reach: 130 });
  for (const p of places.filter((one) => one.kind === 'planter')) pot(p.x, p.z, 0.4, 'plant');
  const tuft = plant(grass(random), [0.9, 0.6, 0.9], 1, { reach: 90, shadow: false });
  for (let k = 0; k < 460; k++) {
    const [x, z] = [49 + random() ** 0.6 * 10.3, -125 + random() * 250];
    if (Math.sin(z * 0.21) + Math.sin(z * 0.083 + 2) > -0.1 && free(x, z, 0.4)) tuft(x, z, -0.03, 'grass');
  }
  return { update, material };
}
