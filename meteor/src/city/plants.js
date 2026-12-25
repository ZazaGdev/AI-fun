import { CanvasTexture, DoubleSide, LinearMipmapLinearFilter, MeshPhysicalNodeMaterial, SRGBColorSpace } from 'three/webgpu';
import { attribute, cameraPosition, cos, float, fract, max, mix, normalize, positionWorld, sin, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, dot } from 'three/tsl';
import { SQUARE, groundHeight, isRoad, onTerrace } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { dusted } from '../materials/dusted.js';
import { inside } from './layout.js';
import { slopePlan } from './slope.js';
import { LEAF_TURN, LEAVES, createBending } from './bending.js';
import { createSwaying } from './swaying.js';
import { STREAMING, WOOD } from './wood.js';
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
  const leaf = (x, y, turn, long) => {
    const g = 0.6 + random() * 0.55;
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.fillStyle = `rgb(${Math.round((70 + random() * 26) * g)},${Math.round(98 * g)},${Math.round(36 * g)})`;
    c.beginPath();
    c.ellipse(long * 0.5, 0, long * 0.5, long * 0.24, 0, 0, 7);
    c.fill();
    c.strokeStyle = `rgba(150,165,90,${0.35 * g})`;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(2, 0);
    c.lineTo(long * 0.9, 0);
    c.stroke();
    c.restore();
  };
  for (let twig = 0; twig < 9; twig++) {
    const a = twig * 0.9 + random() * 0.5;
    const long = SIZE * (0.3 + random() * 0.13);
    const bend = (random() - 0.5) * 0.9;
    for (let k = 1; k <= 14; k++) {
      const t = k / 14;
      const [x, y] = [SIZE / 2 + Math.cos(a + bend * t) * long * t, SIZE / 2 + Math.sin(a + bend * t) * long * t];
      for (const s of [-1, 1]) leaf(x, y, a + bend * t + s * (0.5 + random() * 0.7), 27 + random() * 15);
    }
  }
  const made = new CanvasTexture(canvas);
  Object.assign(made, { colorSpace: SRGBColorSpace, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4 });
  return made;
}

export function createLeafMaterial(fields, pieces, sky, bending) {
  const material = new MeshPhysicalNodeMaterial();
  // With the full gloss of a hard surface, leaves between the eye and the sun flash white.
  material.specularIntensity = 0.12;
  material.side = DoubleSide;
  const { now, before } = bending;
  const nodes = pieces.nodes();
  const extra = attribute('extra', 'vec4');
  material.positionNode = nodes.position((p, was) => {
    const t = was ? before : now;
    const wind = sin(t.mul(1.3).add(p.x.mul(0.35)).add(p.z.mul(0.27))).mul(0.5).add(sin(t.mul(3.7).add(p.x.mul(1.3)).add(p.y)).mul(0.22)).add(0.35);
    const flutter = sin(t.mul(7.3).add(p.x.mul(4.1)).add(p.z.mul(5.3))).mul(0.025);
    const move = vec3(wind.mul(0.1), flutter, wind.mul(0.05)).mul(extra.z);
    return p.add(move);
  }, bending.shape);
  const spot = varying(extra.xy);
  const look = varying(attribute('look', 'vec4'));
  const picture = texture(leafPicture(), spot);
  const plain = step(spot.x, -0.5);
  material.alphaTest = 0.45;
  // Small pictures blend leaf and gap, so from afar a fixed limit would eat the crown away.
  // Torn plants lose their leaves one by one, because a full round crown on a stripped tree looks freshly planted.
  const lot = fract(look.x.mul(255).round().mul(0.618).add(look.y.mul(255).round().mul(0.377)));
  // One twig of the nine is left on a card, because the whole star of them reads as a flower on a bare branch.
  const twig = lot.mul(157);
  const limp = step(0.8, dot(normalize(spot.sub(0.5).add(0.0001)), vec2(cos(twig), sin(twig)))).max(step(nodes.soil, 0.25));
  const holds = step(nodes.soil.mul(0.95), lot).mul(limp);
  material.opacityNode = max(picture.a.mul(positionWorld.sub(cameraPosition).length().div(28).add(1).min(3.2)).mul(holds), plain);
  const n0 = normalize(varying(nodes.turned(bending.turn(attribute('normal', 'vec4').xyz))));
  const p = positionWorld;
  const eye = normalize(cameraPosition.sub(p));
  const turned = n0.mul(step(0, dot(n0, eye)).mul(2).sub(1)).toVar();
  // A leaf card is lit as part of its crown, and seen along that surface it would mirror the whole sky and turn white.
  const n = normalize(turned.add(eye.mul(max(0, float(0.55).sub(dot(turned, eye)))))).toVar();
  const paint = look.rgb.mul(look.rgb);
  const flat = mix(picture.rgb.mul(paint).mul(2.1), paint, plain).mul(nodes.seed.mul(0.35).add(0.8));
  // A crown thrown over shows the paler undersides of part of its leaves.
  const foliage = step(-0.5, spot.x).max(step(spot.x, -1.02));
  const turnedUp = smoothstep(0.05, 0.4, bending.thrown()).mul(foliage).mul(step(fract(lot.mul(7.31)), 0.6));
  const seen = mix(flat, vec3(flat.dot(vec3(0.3, 0.59, 0.11))).mul(vec3(1.05, 1.18, 1.1)), turnedUp.mul(0.7));
  const got = dusted(fields, { p, n: vec3(0, 1, 0), color: mix(seen, vec3(0.1, 0.077, 0.052), nodes.soil.mul(1.6).min(0.94)), rough: float(0.55), hold: 0.72 });
  const through = max(0, dot(n, sky.sunNode).negate()).mul(max(0, dot(eye.negate(), sky.sunNode)).mul(0.7).add(0.3));
  material.colorNode = got.color;
  material.emissiveNode = got.color.mul(vec3(0.95, 1.2, 0.3)).mul(through.min(0.5).mul(sky.sunLight * 0.1)).mul(nodes.shade).mul(got.dirt.oneMinus());
  material.roughnessNode = got.rough.max(0.62);
  material.metalnessNode = float(0);
  material.aoNode = nodes.shade;
  material.normalNode = transformNormalToView(normalize(n.add(vec3(0, 0.35, 0))));
  return { material, update(time) { before.value = now.value; now.value = time; } };
}

const mixed = (a, b, t) => a + (b - a) * t;

const palmLine = (tall, bend) => (t) => [bend * t * t, tall * t, bend * 0.35 * Math.sin(t * 2)];
const treeFork = (tall) => [0.05, tall * 0.42, 0.04];

function palm(random, tall, bend) {
  const leaves = createWriter({ instanced: true, extra: 4 });
  const middle = [0, tall / 2, 0];
  const at = palmLine(tall, bend);
  leaves.set({ middle });
  const scars = [];
  for (let y = 0; y < tall;) { scars.push(y / tall); y += 0.07 + random() * 0.13; }
  scars.push(1);
  leaves.set({ color: [0.15, 0.122, 0.095], shade: 0.9 });
  for (let i = 0; i < scars.length - 1; i++) {
    const [t0, t1] = [scars[i], scars[i + 1]];
    const tone = 0.78 + random() * 0.5;
    const warm = random() * 0.02;
    leaves.set({ color: [(0.145 + warm) * tone, 0.12 * tone, (0.096 - warm * 0.5) * tone] });
    const [tilt, turn] = [0.012 + random() * 0.02, random() * 6.283];
    leaves.sheet((s, v) => {
      const a = -s * 6.283;
      const t = Math.min(1, Math.max(0, mixed(t0, t1, v) + (tilt * Math.sin(a + turn)) / tall * (i ? 1 : 0)));
      const c = at(t);
      const r = (0.185 - 0.065 * t + 0.13 * Math.exp(-t * 16)) * (1 + 0.035 * (1 - v) * (0.6 + 0.4 * Math.sin(a * 3 + i)) + 0.02 * Math.sin(a * 5 + i * 1.7));
      return [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r];
    }, 11, 2, { shade: (s, v) => 0.62 + 0.35 * Math.min(1, v * 2.2), values: (s, v) => { const t = mixed(t0, t1, v); return [-1, 0, t * t * 0.5, t * tall]; } });
  }
  for (let k = 0; k < 34; k++) {
    const a = k * 2.399;
    const t = 1 - (0.95 * (1 - k / 34)) / tall;
    const c = at(t);
    const [r, long] = [0.12 + 0.05 * (k / 34), 0.14 + random() * 0.2];
    const d = [Math.cos(a), Math.sin(a)];
    const tone = 0.6 + random() * 0.7;
    leaves.set({ color: k % 4 ? [0.17 * tone, 0.12 * tone, 0.07 * tone] : [0.13 * tone, 0.14 * tone, 0.06 * tone], shade: 0.8 });
    const foot = [c[0] + d[0] * r, c[1], c[2] + d[1] * r];
    const tip = [c[0] + d[0] * (r + long * 0.45), c[1] + long, c[2] + d[1] * (r + long * 0.45)];
    const wide = (w) => [-d[1] * w, 0, d[0] * w];
    const v = [-1, 0, 0.5, tall * t];
    const ring = [[foot, -0.07], [foot, 0.07], [tip, 0.028], [tip, -0.028]].map(([p, w]) => p.map((q, i) => q + wide(w)[i]));
    leaves.quad(ring, unit([d[0], -0.4, d[1]]), [0.4, 0.4, 0.9, 0.9], Array(4).fill(v));
  }
  const crown = at(1);
  const fronds = LEAVES;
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
    const heading = k + (((a % 6.2832) + 6.2832) % 6.2832) / LEAF_TURN;
    const value = (t, foot = t) => [-1 - foot, heading, 0.5 + t * 1.6, tall];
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
        const [v0, v1, v2] = [value(t), value(t + 0.25, t), value(t + 0.6, t)];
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

function tree(random, tall, count, hue = [1, 1, 1]) {
  const w = createWriter({ instanced: true, extra: 4 });
  const bark = { middle: [0, tall / 2, 0], color: [0.15, 0.125, 0.1], shade: 0.85 };
  w.set(bark);
  const limb = (a, b, r0, r1, sides = 7) => {
    const sway = [(random() - 0.5) * 0.24, (random() - 0.5) * 0.24];
    w.sheet((s, t) => {
      const bend = Math.sin(t * Math.PI);
      const r = (r0 + (r1 - r0) * t) * (1 + 0.09 * Math.sin(s * 25 + t * 9));
      return [a[0] + (b[0] - a[0]) * t + sway[0] * bend + Math.cos(-s * 6.283) * r, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + sway[1] * bend + Math.sin(-s * 6.283) * r];
    }, sides, 6, { values: (s, t) => [-1, 0, 0.1, Math.max(0, a[1] + (b[1] - a[1]) * t)] });
  };
  const fork = treeFork(tall);
  limb([0, -0.1, 0], fork, 0.14, 0.1, 9);
  const tips = [];
  const main = 5;
  for (let k = 0; k < main; k++) {
    const a = (k / main) * 6.283 + random() * 0.7;
    const reach = tall * (k === 0 ? 0.05 : 0.13 + random() * 0.07);
    const knee = [Math.cos(a) * reach, tall * (k === 0 ? 0.72 : 0.56 + random() * 0.12), Math.sin(a) * reach];
    limb(fork, knee, 0.065, 0.04);
    for (let j = 0; j < 3; j++) {
      const b = a + (j - 1) * 0.95 + (random() - 0.5) * 0.5;
      const far = tall * (0.09 + random() * 0.1);
      const tip = [knee[0] + Math.cos(b) * far, knee[1] + tall * (0.05 + random() * 0.17), knee[2] + Math.sin(b) * far];
      limb(knee, tip, 0.034, 0.012, 5);
      tips.push(tip);
    }
    if (k % 2) tips.push([knee[0] * 1.1, knee[1] + tall * 0.05, knee[2] * 1.1]);
  }
  const clumps = tips.filter(() => random() < 0.87);
  for (const [x, y, z] of clumps) {
    const size = tall * (0.085 + random() * 0.055);
    const tone = 0.8 + random() * 0.4;
    const color = [0.47 * tone + random() * 0.07, 0.52 * tone, 0.36 * tone].map((v, k) => v * hue[k]);
    cards(w, random, Math.round(count / clumps.length), [x, y + size * 0.2, z], [size * 1.25, size * 0.95, size * 1.25], 0.165, color, tall);
  }
  return w.geometry();
}

function bush(random, size, count, leaf, color) {
  const w = createWriter({ instanced: true, extra: 4 });
  w.set({ middle: [0, size[1] / 2, 0] });
  cards(w, random, count, [0, size[1] * 0.55, 0], [size[0] / 2, size[1] / 2, size[2] / 2], leaf, color, size[1]);
  return w.geometry();
}

function cypress(random, tall) {
  const w = createWriter({ instanced: true, extra: 4 });
  w.set({ middle: [0, tall / 2, 0], color: [0.14, 0.11, 0.085], shade: 0.8 });
  w.sheet((s, t) => [Math.cos(-s * 6.283) * (0.13 - 0.05 * t), t * tall * 0.45 - 0.1, Math.sin(-s * 6.283) * (0.13 - 0.05 * t)], 6, 3, { values: (s, t) => [-1, 0, 0.1, t * tall * 0.45] });
  const levels = 14;
  for (let k = 0; k < levels; k++) {
    const t = k / (levels - 1);
    const wide = 0.95 * Math.sin((0.16 + t * 0.8) * Math.PI) ** 0.8 + 0.12;
    cards(w, random, 34, [(random() - 0.5) * 0.14, 0.6 + t * (tall - 1), (random() - 0.5) * 0.14], [wide * 0.85, tall / levels, wide * 0.85], 0.19, [0.2, 0.28, 0.19], tall);
  }
  return w.geometry();
}

function grass(random, tint = [1, 1, 1]) {
  const w = createWriter({ instanced: true, extra: 4 });
  w.set({ middle: [0, 0.3, 0] });
  for (let k = 0; k < 90; k++) {
    const [a, r, h] = [random() * 6.283, Math.sqrt(random()) * 0.42, 0.3 + random() * 0.42];
    const [x, z, dx, dz] = [Math.cos(a) * r, Math.sin(a) * r, Math.cos(a + random() - 0.5) * h * 0.55, Math.sin(a + random() - 0.5) * h * 0.55];
    w.set({ color: [0.2 + random() * 0.1, 0.21 + random() * 0.07, 0.085].map((v, k) => v * tint[k]), shade: 0.8 });
    const row = (t, half) => [-1, 1].map((s) => w.point([x + dx * t * t - dz * s * half / h, h * t * (1 - 0.18 * t), z + dz * t * t + dx * s * half / h], unit([-dx, 0.7, -dz]), 0.4 + 0.6 * t, [-1, 0, t * 1.2, h * t]));
    const [p, q, s] = [row(0, 0.006), row(0.55, 0.005), row(1, 0.001)];
    for (const [m, n] of [[p, q], [q, s]]) { w.triangle(m[0], m[1], n[1]); w.triangle(m[0], n[1], n[0]); }
  }
  return w.geometry();
}

const palmShape = (tall, bend) => ({ knee: tall * 0.5, base: tall * 0.985, pivot: palmLine(tall, bend)(1), leaves: true });
const treeShape = (tall) => ({ knee: tall * 0.42, base: tall * 0.42, pivot: treeFork(tall) });

const bows = (hz, stem, crown) => ({ hz, stem, crown });

export function createPlants({ pieces, fields, herd, buildings }, { sky, places }) {
  const random = randomFrom(33);
  const bending = createBending(pieces.list.length);
  const grown = [];
  const swaying = createSwaying(pieces, bending);
  const { material, update } = createLeafMaterial(fields, pieces, sky, bending);
  const plant = (geometry, size, mass, { wood = null, shape = { knee: size[1] * 0.6, base: size[1] * 0.5, limp: true }, bow, ...options } = {}) => {
    const flock = herd({ near: [geometry], materials: [material], change: 1e9, reach: 330, ...options });
    return (x, z, up = 0, kind = 'tree') => {
      const id = flock.add({ kind, at: [x, groundHeight(x, z) + size[1] / 2 + up, z], size, mass, yaw: random() * 6.283 });
      bending.add(id, { tall: size[1], ...shape });
      swaying.add(id, bow);
      grown.push({ id, wood });
    };
  };
  const free = (x, z, room) => !buildings.some((b) => inside({ x0: b.x0 - room, x1: b.x1 + room, z0: b.z0 - room, z1: b.z1 + room }, x, z));
  const clear = (x, z, room) => free(x, z, room) && ![[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].some(([a, b]) => isRoad(x + a * room, z + b * room));
  const palms = [[6.8, 0.9], [8, 1.5], [7.3, -0.5]].map(([tall, bend]) => plant(palm(random, tall, bend), [1.2, tall, 1.2], 420, { wood: WOOD.palm(tall), shape: palmShape(tall, bend), bow: bows(4 / tall, 0.55, STREAMING) }));
  for (let z = -192, k = 0; z < 195; z += 9.5, k++) if (free(64.3, z, 1.2)) palms[k % 3](64.3 + (random() - 0.5) * 0.3, z, 0, 'palm');
  const trees = [[5.4, 1150], [6.6, 1500], [6, 1300]].map(([tall, count]) => plant(tree(random, tall, count), [1, tall, 1], 380, { wood: WOOD.street(tall), shape: treeShape(tall), bow: bows(5.4 / tall, 0.3, 0.45) }));
  for (const [i, p] of places.filter((one) => one.kind === 'tree').entries()) trees[i % 3](p.x, p.z);
  const yard = [plant(bush(random, [1.9, 1.5, 1.9], 150, 0.2, [0.42, 0.5, 0.34]), [1.8, 1.5, 1.8], 40, { reach: 190, shadow: false, bow: bows(1.8, 0.5, 0.35) }), plant(tree(random, 4.2, 330), [1, 4.2, 1], 160, { wood: WOOD.yard(4.2), shape: treeShape(4.2), bow: bows(1.2, 0.32, 0.45) })];
  let planted = 0;
  for (let k = 0; k < 2400 && planted < 460; k++) {
    const hill = k % 3 === 0;
    const [x, z] = hill ? [312 + random() * 120, -190 + random() * 380] : [84 + random() * 228, -196 + random() * 392];
    if (!clear(x, z, 1.4) || inside(SQUARE, x, z) || onTerrace(x, z, 3) || Math.abs(z - 4) < 9) continue;
    if (x > 330 && x < 400 && z > -45 && z < 80) continue;
    yard[hill || k % 4 === 0 ? 1 : 0](x, z, 0, 'bush');
    planted++;
  }
  const pot = plant(bush(random, [0.85, 0.8, 0.85], 60, 0.13, [0.5, 0.56, 0.36]), [0.8, 0.8, 0.8], 6, { reach: 130, bow: bows(2.2, 0.3, 0.3) });
  for (const p of places.filter((one) => one.kind === 'planter')) pot(p.x, p.z, 0.4, 'plant');
  const tuft = plant(grass(random), [0.9, 0.6, 0.9], 1, { reach: 90, shadow: false, bow: bows(2.5, 0.9, 0.4) });
  for (let k = 0; k < 400; k++) {
    const [x, z] = [49 + random() ** 0.6 * 10.3, -195 + random() * 390];
    if (Math.sin(z * 0.21) + Math.sin(z * 0.083 + 2) > -0.1 && free(x, z, 0.4) && (z < 90 || z > 152)) tuft(x, z, -0.03, 'grass');
  }
  // Planted last, so that the random numbers of everything above stay as they were.
  const slope = slopePlan();
  const olives = [[3.3, 620], [3.9, 760], [2.8, 500]].map(([tall, count]) => plant(tree(random, tall, count, [1.5, 1.45, 1.9]), [1, tall, 1], 190, { wood: WOOD.yard(tall), shape: treeShape(tall), bow: bows(4 / tall, 0.26, 0.4) }));
  for (const [x, z, k] of slope.olives) olives[k](x, z);
  const cypresses = [7.4, 5.6].map((tall) => plant(cypress(random, tall), [1.3, tall, 1.3], 300, { shape: { knee: tall * 0.6, base: tall * 0.5, limp: true }, bow: bows(5 / tall, 0.35, 0.15) }));
  for (const [x, z, k] of slope.cypresses) cypresses[k](x, z);
  const shrub = plant(bush(random, [1.3, 1, 1.3], 110, 0.17, [0.5, 0.5, 0.33]), [1.2, 1, 1.2], 25, { reach: 190, shadow: false, bow: bows(1.9, 0.4, 0.3) });
  for (const [x, z] of slope.shrubs) shrub(x, z, -0.12, 'bush');
  const crop = plant(bush(random, [0.75, 0.55, 0.75], 40, 0.14, [0.42, 0.56, 0.24]), [0.7, 0.5, 0.7], 3, { reach: 130, shadow: false, bow: bows(2.2, 0.6, 0.3) });
  for (const [x, z] of slope.crops) crop(x, z, -0.08, 'plant');
  const dry = plant(grass(random, [2.1, 1.55, 1]), [0.9, 0.6, 0.9], 1, { reach: 100, shadow: false, bow: bows(2.5, 0.9, 0.4) });
  for (const [x, z] of slope.tufts) dry(x, z, -0.04, 'grass');
  const old = [9.6, 11].map((tall) => plant(tree(random, tall, 3400, [1.15, 1.1, 0.8]), [1.5, tall, 1.5], 1400, { wood: WOOD.street(tall), shape: treeShape(tall), bow: bows(0.6, 0.16, 0.36) }));
  for (const [i, p] of places.filter((one) => one.kind === 'plane').entries()) old[i % 2](p.x, p.z);
  return {
    update(time) {
      update(time);
      swaying.update(fields.strike.since.value);
      bending.show();
    },
    material, bending, grown,
  };
}
