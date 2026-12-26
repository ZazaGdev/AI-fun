import { KIND, LIT } from '../materials/solid.js';
import { DEEP, INDOORS } from './facade.js';
import { FLOOR } from './layout.js';
import { slab } from './pieces.js';

const AWNINGS = [[0.42, 0.07, 0.05], [0.07, 0.2, 0.15], [0.09, 0.17, 0.3], [0.55, 0.33, 0.09], [0.5, 0.47, 0.4], [0.3, 0.12, 0.1]];
const pick = (list, random) => list[Math.floor(random() * list.length)];

function rollerShutter(core, face, [a, c, d, e], color, open) {
  const low = d + (e - d) * open;
  core.set({ ...face.piece('shopfront', [a, c, low, e, -0.12, -0.08], 14 * (c - a) * (e - low)), color, kind: KIND.metal, shade: 1 });
  for (let v = e - 0.09; v > low; v -= 0.09) {
    const under = Math.max(low, v);
    core.quad([face.at(a, under, -0.085), face.at(c, under, -0.085), face.at(c, under + 0.045, -0.072), face.at(a, under + 0.045, -0.072)], [face.nx, -0.3, face.nz], [0.65, 0.65, 1, 1]);
    core.quad([face.at(a, under + 0.045, -0.072), face.at(c, under + 0.045, -0.072), face.at(c, under + 0.09, -0.085), face.at(a, under + 0.09, -0.085)], [face.nx, 0.3, face.nz], [1, 1, 0.8, 0.8]);
  }
  core.set({ shade: 0.9 });
  face.box(core, a, c, low - 0.05, low + 0.01, -0.12, -0.06);
}

export function shopFront(kit, face, { box: [u0, u1, v0, v1], seed, home, style, b, index, work, indoors }) {
  const { core } = kit;
  const [a, c, d, e] = [u0, u1, v0 - 0.02, v0 + 2.42];
  core.set({ ...home, color: style.base, shade: 1 });
  const opening = [a + 0.001, c - 0.001, d + 0.001, e];
  // Six millimetres of pier are left, or the plates beside the opening are too thin to be drawn and the jambs go with them.
  if (work) work.hole(work.add({ rect: [u0, u1, v0 - 0.02, v1], owner: home, color: style.base, back: indoors }), [a + 0.006, c - 0.006, d, e]);
  else face.panel(core, [u0, u1, v0 - 0.02, v1], opening, { back: INDOORS });
  const fit = () => fitting(kit, face, [a, c, d, e], { u0, u1, v0, seed, home, style, b, index });
  // Everything in the opening and over it is torn off by the blast, whatever the wall round it does.
  if (work) work.tie([u0, u1, v0, e + 0.6], fit, true);
  else fit();
}

function fitting(kit, face, [a, c, d, e], { u0, u1, v0, seed, home, style, b, index }) {
  const { core, trim, printed, signs, pieces } = kit;
  const { random } = style;
  const closed = seed < 0.28;
  let leftPane = null;
  if (!closed && b.detailed) {
    const middle = face.at((a + c) / 2, v0 + 2.2, 0);
    (b.shops ??= []).push({ x: middle[0], y: middle[1], z: middle[2], nx: face.nx, nz: face.nz, wide: c - a, lit: seed > 0.34 });
  }
  if (closed) rollerShutter(core, face, [a, c, d, e], pick([[0.32, 0.33, 0.33], [0.13, 0.2, 0.24], [0.35, 0.3, 0.22], [0.2, 0.24, 0.2]], random), 0);
  else {
    const low = seed < 0.62 ? d + 0.42 : d + 0.08;
    const doorSide = index % 2 ? 1 : 0;
    const split = c - a > 2.3 ? (doorSide ? c - 1 : a + 1) : null;
    const front = split === null ? [a, c] : doorSide ? [a, split] : [split, c];
    const pen = { ...face.piece('shopfront', [a, c, d, e, -DEEP, -0.1], 70 * (c - a)), color: style.trim, kind: KIND.smooth, shade: 0.9 };
    core.set(pen);
    if (low > d + 0.1) face.box(core, front[0], front[1], d, low, -DEEP + 0.02, -0.09, 'tf');
    const parts = front[1] - front[0] > 2.6 ? 2 : 1;
    face.frame(core, [...front, low, e], { bars: parts - 1, w: -0.17, thick: 0.07, wide: 0.06, cross: 0.82 });
    for (let k = 0; k < parts; k++) {
      const wide = (front[1] - front[0]) / parts;
      const id = face.pane([front[0] + k * wide + 0.03, front[0] + (k + 1) * wide - 0.03, low + 0.03, e - 0.03], -0.14, { roomAt: [u0, u1, v0], see: true, seed: random(), mass: 25 });
      if (!k && front[0] === a) leftPane = id;
    }
    if (split !== null) {
      const door = doorSide ? [split, c] : [a, split];
      core.set(pen);
      face.frame(core, [...door, d + 0.02, e], { bars: 0, w: -0.17, thick: 0.06, wide: 0.09, cross: 0.86 });
      const id = face.pane([door[0] + 0.08, door[1] - 0.08, d + 0.2, e - 0.05], -0.14, { roomAt: [u0, u1, v0], see: true, seed: random(), mass: 25 });
      if (door[0] === a) leftPane = id;
      core.set({ ...pen, kind: KIND.chrome, color: [0.5, 0.5, 0.48] });
      const hu = doorSide ? door[0] + 0.14 : door[1] - 0.14;
      core.tube([face.at(hu, d + 0.85, -0.05), face.at(hu, d + 1.3, -0.05)], 0.014, 6);
    }
    if (random() < 0.4) {
      core.set({ ...pen });
      rollerShutter(core, face, [a, c, d, e], [0.3, 0.3, 0.29], 0.86);
    }
  }
  const [s0, s1] = [a + 0.05, c - 0.05];
  const tall = Math.min(0.56, (s1 - s0) / 4.1);
  const board = face.piece('sign', [s0, s1, e + 0.04, e + 0.04 + tall, 0, 0.1], 14);
  core.set({ ...board, color: [0.3, 0.29, 0.27], kind: KIND.metal, shade: 0.95 });
  face.box(core, s0, s1, e + 0.03, e + 0.05 + tall, 0, 0.09);
  printed.set({ ...board, color: [1, 1, 1], kind: 0, shade: 1 });
  const name = signs.names[Math.floor((b.id * 5 + index * 7 + face.long) % signs.names.length)];
  printed.quad([[s0, e + 0.05], [s1, e + 0.05], [s1, e + 0.03 + tall], [s0, e + 0.03 + tall]].map(([u, v]) => face.at(u, v, 0.094)), [face.nx, 0, face.nz], null, signs.corners(name));
  if (random() < 0.5 && !closed) {
    const poster = signs.posters[Math.floor(random() * 8)];
    printed.set({ piece: leftPane, middle: pieces.list[leftPane].at });
    printed.quad([[a + 0.12, d + 0.8], [a + 0.5, d + 0.8], [a + 0.5, d + 1.37], [a + 0.12, d + 1.37]].map(([u, v]) => face.at(u, v, -0.136)), [face.nx, 0, face.nz], null, signs.corners(poster));
  }
  if (random() < 0.62) awning(core, trim, face, [a - 0.1, c + 0.1, e - 0.02], pick(AWNINGS, random), random);
}

function awning(core, trim, face, [a, c, v], color, random) {
  const out = 1.15 + random() * 0.5;
  const drop = 0.5 + random() * 0.15;
  const pen = { ...face.piece('awning', [a, c, v - drop, v, 0, out], 22, slab([face.nx, face.nz], (drop - 0.18) / out, c - a, out, 0.16)), kind: KIND.cloth };
  const count = Math.max(4, Math.round((c - a) / 0.28));
  const striped = random() < 0.65;
  const sag = (s) => 0.03 * Math.sin(s * Math.PI);
  for (let k = 0; k < count; k++) {
    const [s0, s1] = [a + ((c - a) * k) / count, a + ((c - a) * (k + 1)) / count];
    core.set({ ...pen, color: striped && k % 2 ? [0.58, 0.55, 0.47] : color });
    for (const side of [1, -1]) for (let j = 0; j < 3; j++) {
      const [p, q] = [j / 3, (j + 1) / 3];
      const y = (s) => v - 0.02 - (drop - 0.18) * s - sag(s);
      core.quad([face.at(s0, y(p), out * p), face.at(s1, y(p), out * p), face.at(s1, y(q), out * q), face.at(s0, y(q), out * q)], [face.nx * 0.3 * side, side, face.nz * 0.3 * side], side < 0 ? [0.4, 0.4, 0.5, 0.5] : null);
    }
    const hang = v - 0.02 - (drop - 0.18);
    core.quad([face.at(s0, hang, out), face.at(s1, hang, out), face.at(s1 - 0.02, hang - 0.17, out + 0.01), face.at(s0 + 0.02, hang - 0.17, out + 0.01)], [face.nx, 0, face.nz]);
  }
  trim.set({ ...pen, color: [0.4, 0.4, 0.38], kind: KIND.metal, shade: 0.8 });
  for (const u of [a + 0.06, c - 0.06]) trim.tube([face.at(u, v - drop - 0.25, 0.02), face.at(u, v - drop + 0.14, out - 0.03)], 0.012, 5);
}

export function rooms({ pieces, core, trim }, b, style, lid = null) {
  const { random } = style;
  const [x0, x1, z0, z1] = [b.x0 + DEEP, b.x1 - DEEP, b.z0 + DEEP, b.z1 - DEEP];
  const y = b.ground + 0.1;
  const top = b.ground + FLOOR - 0.05;
  const middle = [(x0 + x1) / 2, y + 1.4, (z0 + z1) / 2];
  const id = pieces.add({ kind: 'rooms', at: middle, size: [x1 - x0, 2.9, z1 - z0], mass: 0, building: b.id });
  const pen = { piece: id, middle, shade: 0.24 };
  // A house with no lit shop still has someone at home now and then.
  const lit = b.shops?.some((s) => s.lit) || (b.id * 37) % 10 < 2 ? LIT : 0;
  const cells = [Math.max(1, Math.ceil((x1 - x0) / 2)), Math.max(1, Math.ceil((z1 - z0) / 2))];
  const plate = (h, out, color, kind) => {
    core.set({ ...pen, color, kind });
    for (let i = 0; i < cells[0]; i++) for (let j = 0; j < cells[1]; j++) {
      const at = (a, c) => [x0 + ((x1 - x0) * (i + a)) / cells[0], h, z0 + ((z1 - z0) * (j + c)) / cells[1]];
      const ring = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
      core.quad(ring, [0, out, 0], ring.map(([x, , z]) => 0.09 + 0.42 * Math.exp(-Math.min(x - x0, x1 - x, z - z0, z1 - z) / 1.6)));
    }
  };
  plate(y, 1, [[0.33, 0.3, 0.25], [0.24, 0.17, 0.12], [0.36, 0.35, 0.33]][b.id % 3], KIND.paving + lit);
  // Because the ceiling and the inner walls of a torn house would hang over its stumps.
  Object.assign(pen, lid);
  plate(top, -1, [0.52, 0.51, 0.47], KIND.concrete + lit);
  const paint = [[0.5, 0.46, 0.38], [0.38, 0.44, 0.44], [0.55, 0.44, 0.34]][(b.id * 3) % 3];
  const deepX = x1 - x0 > 9;
  core.set({ ...pen, color: paint, kind: KIND.plaster + lit, shade: 0.17 });
  const mid = deepX ? (x0 + x1) / 2 : null;
  if (mid) core.box([mid - 0.07, y, z0], [mid + 0.07, top, z1], 'xX');
  for (let z = z0 + 5 + random() * 2; z < z1 - 3; z += 4.5 + random() * 3) {
    core.set({ color: paint.map((v) => v * (0.8 + random() * 0.3)) });
    core.box([x0 + 0.4, y, z - 0.06], [mid ? mid - 0.07 : x1 - 0.4, top, z + 0.06], 'zZxX');
    if (mid) core.box([mid + 0.07, y, z - 0.06], [x1 - 0.4, top, z + 0.06], 'zZxX');
  }
  const near = (x, z) => 0.1 + 0.3 * Math.exp(-Math.min(x - x0, x1 - x, z - z0, z1 - z) / 1.8);
  const thing = (x, z, w, d, h, color) => {
    const at = [x + w / 2, y + h / 2, z + d / 2];
    const mass = 30 + w * d * h * 90;
    core.set({ piece: pieces.add({ kind: 'furniture', at, size: [w, h, d], mass, building: b.id }), middle: at, color, kind: KIND.smooth + lit, shade: near(x, z) });
    return core.pen;
  };
  const goods = [[0.42, 0.1, 0.07], [0.5, 0.4, 0.12], [0.1, 0.24, 0.32], [0.45, 0.44, 0.4], [0.12, 0.28, 0.14], [0.3, 0.16, 0.08]];
  for (const [wallX, dir] of [[x0, 1], [x1, -1]]) {
    for (let z = z0 + 0.9; z < z1 - 1.6; z += 1.5 + random() * 1.2) {
      const kind = random();
      const x = wallX + dir * (1.3 + random() * 1.8);
      if (kind < 0.5) {
        const [w, d, h] = random() < 0.5 ? [0.36, 1.25, 1.75] : [1.25, 0.36, 1.5];
        thing(x - w / 2, z, w, d, h, [0.4, 0.38, 0.33]);
        for (let v = 0.08; v < h; v += 0.36) core.box([x - w / 2, y + v, z], [x + w / 2, y + v + 0.03, z + d]);
        for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) core.box([x - w / 2 + p * (w - 0.03), y, z + q * (d - 0.03)], [x - w / 2 + p * (w - 0.03) + 0.03, y + h, z + q * (d - 0.03) + 0.03], 'xXzZ');
        const long = Math.max(w, d);
        trim.set({ ...core.pen });
        for (let v = 0.11; v < h - 0.2; v += 0.36) for (let s = 0.05; s < long - 0.15; s += 0.13 + random() * 0.08) {
          if (random() < 0.2) continue;
          const tall = 0.13 + random() * 0.15;
          trim.set({ color: pick(goods, random) });
          const [px, pz] = w > d ? [x - w / 2 + s, z + 0.08] : [x - w / 2 + 0.08, z + s];
          trim.box([px, y + v, pz], [px + 0.1, y + v + tall, pz + 0.1], 'xXYzZ');
        }
      } else if (kind < 0.72) {
        thing(x - 0.35, z, 0.7, 0.7, 0.74, [0.32, 0.2, 0.11]);
        core.box([x - 0.35, y + 0.7, z], [x + 0.35, y + 0.74, z + 0.7]);
        core.tube([[x, y, z + 0.35], [x, y + 0.7, z + 0.35]], 0.035, 6);
        for (const s of [-1, 1]) {
          thing(x - 0.2, z + 0.35 + s * 0.62 - 0.2, 0.4, 0.4, 0.86, [0.26, 0.14, 0.07]);
          core.box([x - 0.2, y + 0.42, z + 0.15 + s * 0.62], [x + 0.2, y + 0.46, z + 0.55 + s * 0.62]);
          for (const p of [-1, 1]) for (const q of [-1, 1]) core.box([x + p * 0.18 - 0.015, y, z + 0.35 + s * 0.62 + q * 0.18 - 0.015], [x + p * 0.18 + 0.015, y + (q === s ? 0.86 : 0.42), z + 0.35 + s * 0.62 + q * 0.18 + 0.015], 'xXzZ');
          core.box([x - 0.2, y + 0.62, z + 0.35 + s * 0.8 - 0.015], [x + 0.2, y + 0.84, z + 0.35 + s * 0.8 + 0.015]);
        }
      } else if (kind < 0.86) {
        thing(x - 0.3, z, 0.6, 1.4, 1.02, pick([[0.3, 0.17, 0.09], [0.4, 0.4, 0.38], [0.12, 0.2, 0.22]], random));
        core.box([x - 0.27, y, z + 0.03], [x + 0.27, y + 0.97, z + 1.37]);
        core.set({ color: [0.5, 0.49, 0.46] });
        core.box([x - 0.32, y + 0.97, z], [x + 0.32, y + 1.02, z + 1.4]);
      }
    }
  }
}
