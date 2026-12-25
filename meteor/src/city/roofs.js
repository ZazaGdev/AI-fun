import { noise2, randomFrom, smooth } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { slab } from './pieces.js';
import { unit } from './writer.js';

const pick = (list, random) => list[Math.floor(random() * list.length)];
const TILE_PAINT = [[0.36, 0.15, 0.085], [0.3, 0.13, 0.08], [0.4, 0.19, 0.11], [0.27, 0.15, 0.11]];
const SHEET_PAINT = [[0.4, 0.41, 0.4], [0.3, 0.16, 0.1], [0.17, 0.27, 0.3], [0.3, 0.33, 0.27], [0.44, 0.4, 0.33]];

export function roofOf(kit, b, style, home, faces) {
  if (b.flat) flatRoof(kit, b, style, home, faces);
  else if (style.timber) pitched(kit, b, style, home, b.family === 'kiosk' ? 'sheet' : style.strip < 0.5 ? 'tiles' : 'sheet');
  else if (b.family === 'house' && style.strip < 0.62) pitched(kit, b, style, home, 'tiles');
  else flatRoof(kit, b, style, home, faces);
}

function rafters(core, { at, out, side, edge, slope, thick, top, l0, l1, k, count, chance }) {
  const on = (s, l, down) => at(side * s, top - s * slope - down, l);
  const bar = (s0, s1, m0, m1, d0, d1) => {
    const up = [on(s0, m0, d0), on(s0, m1, d0), on(s1, m1, d0), on(s1, m0, d0)];
    const low = [on(s0, m0, d1), on(s0, m1, d1), on(s1, m1, d1), on(s1, m0, d1)];
    core.quad(up, out);
    core.quad(low, out.map((v) => -v), [0.6, 0.6, 0.6, 0.6]);
    const along = at(0, 0, 1).map((v, i) => v - at(0, 0, 0)[i]);
    const down = at(side, 0, 0).map((v, i) => v - at(0, 0, 0)[i]);
    [[0, 1, down, -1], [1, 2, along, 1], [2, 3, down, 1], [3, 0, along, -1]].forEach(([i, j, n, sign]) => core.quad([up[i], up[j], low[j], low[i]], n.map((v) => v * sign), [0.7, 0.7, 0.6, 0.6]));
  };
  core.set({ color: [0.27, 0.2, 0.13], kind: KIND.planks, shade: 0.7 });
  // Boards end unevenly past the joint, because the next part of the roof hides them there until the two come apart.
  const wide = 0.24;
  for (let s = 0.02; s + wide < edge - 0.02; s += wide + 0.012) {
    if (chance() < 0.16) continue;
    const from = k ? l0 + (chance() - 0.6) * 0.5 : l0 + 0.02;
    const to = k < count - 1 ? l1 + (chance() - 0.4) * 0.5 : l1 - 0.02;
    bar(s, s + wide, from, to, 0.012, 0.03);
  }
  for (let m = l0 + 0.35; m < l1; m += 0.75) bar(0.1 + chance() * 0.2, edge - 0.08 - chance() * 0.12, m - 0.035, m + 0.035, thick + 0.002, thick + 0.12);
}

function pitched({ pieces, core }, b, style, home, cover) {
  const { random } = style;
  const alongX = b.x1 - b.x0 > b.z1 - b.z0;
  const [w, long] = alongX ? [b.z1 - b.z0, b.x1 - b.x0] : [b.x1 - b.x0, b.z1 - b.z0];
  const eaves = b.family === 'kiosk' ? 0.55 : 0.45;
  const pitch = cover === 'tiles' ? 0.4 : 0.24 + random() * 0.12;
  const y0 = b.ground + b.height;
  const rise = Math.min(3.2, (w / 2) * pitch);
  const [cx, cz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  const at = (s, y, l) => (alongX ? [cx + l, y, cz + s] : [cx + s, y, cz + l]);
  const paint = pick(cover === 'tiles' ? TILE_PAINT : SHEET_PAINT, random);
  const kind = cover === 'tiles' ? (alongX ? KIND.tilesX : KIND.tilesZ) : (alongX ? KIND.sheetX : KIND.sheetZ);
  const count = b.detailed ? Math.max(2, Math.round(long / 3)) : 1;
  const half = long / 2 + (b.family === 'kiosk' ? 0.4 : 0.3);
  const [edge, slope] = [w / 2 + eaves, rise / (w / 2)];
  for (const side of [-1, 1]) for (let k = 0; k < count; k++) {
    const [l0, l1] = [-half + (2 * half * k) / count, -half + (2 * half * (k + 1)) / count];
    const low = y0 - eaves * slope;
    const middle = at(side * edge / 2, (low + y0 + rise) / 2, (l0 + l1) / 2);
    const size = alongX ? [l1 - l0, rise + 0.3, edge] : [edge, rise + 0.3, l1 - l0];
    const lay = slab(alongX ? [0, side] : [side, 0], slope, l1 - l0, edge, cover === 'tiles' ? 0.25 : 0.17);
    core.set({ piece: pieces.add({ kind: 'roof', at: middle, size, mass: edge * (l1 - l0) * (cover === 'tiles' ? 55 : 14), building: b.id, lay }), middle, color: paint.map((v) => v * (0.9 + random() * 0.2)), kind, shade: 1 });
    const out = alongX ? [0, 1, side * slope] : [side * slope, 1, 0];
    const thick = cover === 'tiles' ? 0.13 : 0.05;
    const rows = b.detailed && cover === 'tiles' ? Math.round(edge / 0.33) : 1;
    // Real steps from row to row, because the edge of a tile roof against the sky is what the eye checks first.
    const deck = { ...core.pen };
    const cover2 = b.weak ? { ...deck, piece: pieces.add({ kind: 'cover', at: middle, size, mass: 1, building: b.id }) } : deck;
    const chance = randomFrom(b.id * 97 + k * 7 + side);
    const across = b.weak ? Math.round((l1 - l0) / (cover === 'tiles' ? 0.42 : 0.7)) : 1;
    for (let r = 0; r < rows; r++) {
      const [s0, s1] = [(edge * r) / rows, (edge * (r + 1)) / rows];
      const [h0, h1] = [y0 + rise - s0 * slope, y0 + rise - s1 * slope + (rows > 1 ? 0.035 : 0)];
      for (let c = 0; c < across; c++) {
        const [m0, m1] = [l0 + ((l1 - l0) * c) / across, l0 + ((l1 - l0) * (c + 1)) / across];
        // These cells leave with the first jolt of a falling roof, so that its parts show gaps and torn edges.
        const brittle = c === 0 || c === across - 1 || r >= rows - 1 ? 0.6 : 0.2 + 0.3 * smooth(0.35, 0.75, noise2(m0 * 0.9 + side * 9, s0 * 0.9 + b.id));
        core.set(chance() < brittle ? cover2 : deck);
        core.quad([at(side * s0, h0, m0), at(side * s0, h0, m1), at(side * s1, h1, m1), at(side * s1, h1, m0)], out);
        // Not the riser's own normal, because far rows are thinner than a pixel and then crawl.
        if (rows > 1) core.quad([at(side * s1, h1, m0), at(side * s1, h1, m1), at(side * s1, h1 - 0.045, m1), at(side * s1, h1 - 0.045, m0)], out, [0.8, 0.8, 0.4, 0.4]);
      }
    }
    core.set(deck);
    if (b.weak) rafters(core, { at, out, side, edge, slope, thick, top: y0 + rise, l0, l1, k, count, chance });
    core.set({ color: style.trim, kind: KIND.planks, shade: 0.45 });
    core.quad([at(0, y0 + rise - thick, l0), at(0, y0 + rise - thick, l1), at(side * edge, low - thick, l1), at(side * edge, low - thick, l0)], out.map((v) => -v));
    core.set({ shade: 0.95 });
    core.quad([at(side * edge, low + 0.02, l0), at(side * edge, low + 0.02, l1), at(side * edge, low - thick - 0.05, l1), at(side * edge, low - thick - 0.05, l0)], alongX ? [0, 0, side] : [side, 0, 0]);
    for (const [l, end] of [[l0, k === 0], [l1, k === count - 1]]) {
      if (end) core.quad([at(0, y0 + rise + 0.02, l), at(side * edge, low + 0.02, l), at(side * edge, low - thick - 0.05, l), at(0, y0 + rise - thick - 0.05, l)], alongX ? [Math.sign(l), 0, 0] : [0, 0, Math.sign(l)]);
    }
  }
  const loose = (kind, at0, size, mass) => (b.weak ? { ...home, piece: pieces.add({ kind, at: at0, size, mass, building: b.id }), middle: at0 } : home);
  const top = [cx, y0 + rise, cz];
  core.set({ ...loose('post', top, alongX ? [half * 2, 0.2, 0.2] : [0.2, 0.2, half * 2], 40), color: paint.map((v) => v * 0.85), kind: cover === 'tiles' ? KIND.concrete : KIND.metal });
  core.tube([at(0, y0 + rise + 0.02, -half), at(0, y0 + rise + 0.02, half)], cover === 'tiles' ? 0.11 : 0.06, 8, { capped: true });
  for (const end of [-1, 1]) {
    const l = (end * long) / 2;
    core.set(loose('gable', at(0, y0 + rise / 2, l), alongX ? [0.12, rise, w * 0.7] : [w * 0.7, rise, 0.12], w * rise * 14));
    const n = alongX ? [end, 0, 0] : [0, 0, end];
    const ring = (l1) => [at(-w / 2, y0 - 0.01, l1), at(w / 2, y0 - 0.01, l1), at(0, y0 + rise - 0.03, l1)];
    const [outer, inner] = [ring(l), ring(l - end * 0.09)];
    core.quad(outer, n);
    if (!b.weak) continue;
    // With a back and edges, because it comes off with the roof and floats with either side up.
    core.set({ color: [0.27, 0.2, 0.13], kind: KIND.planks, shade: 0.75 });
    core.quad(inner, n.map((v) => -v));
    [[0, 1, at(0, -1, 0)], [1, 2, at(rise, w / 2, 0)], [2, 0, at(-rise, w / 2, 0)]].forEach(([i, j, to]) => core.quad([outer[i], outer[j], inner[j], inner[i]], unit(to.map((v, k) => v - at(0, 0, 0)[k]))));
  }
  core.set(home);
}

function flatRoof(kit, b, style, home, faces) {
  const { pieces, core, trim } = kit;
  const { random } = style;
  const top = b.ground + b.height;
  const deck = top - (b.family === 'block' ? 0.85 : 0.5);
  core.set({ ...home, color: [0.4, 0.38, 0.35], kind: KIND.concrete, shade: 0.9 });
  core.quad([[b.x0 + 0.2, deck, b.z0 + 0.2], [b.x1 - 0.2, deck, b.z0 + 0.2], [b.x1 - 0.2, deck, b.z1 - 0.2], [b.x0 + 0.2, deck, b.z1 - 0.2]], [0, 1, 0]);
  for (const { face } of faces) {
    core.set({ ...home, shade: 0.8 });
    face.flat(core, 0.2, face.long - 0.2, deck - b.ground, b.height, -0.2, -1);
    core.set({ color: style.slab, kind: KIND.concrete, shade: 1 });
    face.box(core, -0.05, face.long + 0.05, b.height - 0.02, b.height + 0.07, -0.25, 0.06, 'tdfb');
  }
  if (b.family !== 'block' && !b.detailed) return;
  // The third view stands on this roof, so nothing may rise between it and the square.
  if (b.flat) {
    aerial(kit, home, deck, b.x1 - 0.7, b.z1 - 0.7);
    return;
  }
  const [w, d] = [b.x1 - b.x0, b.z1 - b.z0];
  const put = (sx, sz, dx, dz) => [b.x0 + 0.5 + (w - 1 - dx) * sx, b.z0 + 0.5 + (d - 1 - dz) * sz];
  const [hx, hz] = put(random(), random(), 2.6, 3.4);
  core.set(home);
  core.box([hx, deck, hz], [hx + 2.6, deck + 2.5, hz + 3.4], 'xXzZ');
  core.set({ color: style.slab, kind: KIND.concrete });
  core.box([hx - 0.15, deck + 2.5, hz - 0.15], [hx + 2.75, deck + 2.64, hz + 3.55]);
  core.set({ color: [0.2, 0.22, 0.22], kind: KIND.metal });
  core.box([hx - 0.02, deck + 0.05, hz + 1.2], [hx, deck + 2.05, hz + 2.1], 'xyYzZ');
  const [tx, tz] = put(random(), random(), 1.6, 1.6);
  if (Math.abs(tx - hx) > 2.8 || Math.abs(tz - hz) > 3.6) {
    const at = [tx + 0.8, deck + 1.35, tz + 0.8];
    const id = pieces.add({ kind: 'tank', at, size: [1.5, 1.9, 1.5], mass: 900, building: b.id });
    core.set({ piece: id, middle: at, color: random() < 0.5 ? [0.045, 0.05, 0.055] : [0.45, 0.47, 0.48], kind: KIND.smooth });
    core.lathe([at[0], deck + 0.55, at[2]], [[0, 0], [0.7, 0], [0.7, 0], [0.72, 0.5], [0.69, 0.52], [0.72, 0.54], [0.72, 1.1], [0.66, 1.25], [0.25, 1.42], [0.25, 1.5], [0.25, 1.5], [0, 1.52]], b.detailed ? 18 : 9);
    core.set({ color: [0.3, 0.3, 0.29], kind: KIND.metal });
    for (const [p, q] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) core.box([at[0] + p - 0.03, deck, at[2] + q - 0.03], [at[0] + p + 0.03, deck + 0.55, at[2] + q + 0.03], 'xXzZ');
  }
  if (!b.detailed) return;
  for (let k = 0; k < 2 + random() * 3; k++) dish(core, [b.x0 + 0.6 + random() * (w - 1.2), deck, b.z0 + 0.6 + random() * (d - 1.2)], pieces, b);
  aerial(kit, home, deck, b.x0 + 1 + random() * (w - 2), b.z0 + 0.5);
  if (random() < 0.7) washing(kit, b, deck, random);
}

function aerial({ trim }, home, deck, ax, az) {
  trim.set({ ...home, color: [0.32, 0.32, 0.3], kind: KIND.metal });
  trim.tube([[ax, deck, az], [ax, deck + 3.2, az]], 0.018, 5);
  for (let k = 0; k < 5; k++) trim.tube([[ax - 0.35 + k * 0.03, deck + 2.2 + k * 0.22, az], [ax + 0.35 - k * 0.03, deck + 2.2 + k * 0.22, az]], 0.008, 4);
}

function dish(core, [x, y, z], pieces, b) {
  const id = pieces.add({ kind: 'dish', at: [x, y + 0.6, z], size: [0.8, 1.2, 0.8], mass: 9, building: b.id });
  core.set({ piece: id, middle: [x, y + 0.6, z], color: [0.55, 0.54, 0.5], kind: KIND.metal, shade: 1 });
  core.tube([[x, y, z], [x, y + 0.9, z]], 0.025, 6);
  const [dx, dy, dz] = [-0.35, 0.55, 0.76];
  const side = [dz / Math.hypot(dx, dz), 0, -dx / Math.hypot(dx, dz)];
  const up = [dy * side[2], dz * side[0] - dx * side[2], -dy * side[0]];
  core.sheet((s, t) => {
    const [r, a] = [t * 0.4, s * Math.PI * 2];
    const deep = 0.1 + r * r * 0.75;
    return [0, 1, 2].map((k) => [x, y + 1, z][k] + side[k] * Math.cos(a) * r + up[k] * Math.sin(a) * r + [dx, dy, dz][k] * deep);
  }, 14, 3, { both: true });
  core.tube([[x, y + 0.95, z], [x + dx * 0.6, y + 1 + dy * 0.6, z + dz * 0.6]], 0.01, 4);
}

const CLOTHES = [[0.6, 0.59, 0.56], [0.13, 0.2, 0.36], [0.45, 0.1, 0.08], [0.5, 0.42, 0.2], [0.16, 0.28, 0.22], [0.5, 0.3, 0.3]];
function washing({ pieces, core, trim }, b, deck, random) {
  const x = b.x0 + 1.4 + random() * 2;
  const [z0, z1] = [b.z0 + 1.2, b.z1 - 1.2];
  trim.set({ color: [0.3, 0.3, 0.3], kind: KIND.metal });
  for (const z of [z0, z1]) trim.tube([[x, deck, z], [x, deck + 1.9, z]], 0.025, 5);
  for (const dx of [0, 0.35]) trim.tube([0, 0.25, 0.5, 0.75, 1].map((s) => [x + dx, deck + 1.85 - 0.12 * Math.sin(s * Math.PI), z0 + (z1 - z0) * s]), 0.006, 3);
  for (let z = z0 + 0.4; z < z1 - 0.9; z += 0.75 + random() * 0.5) {
    const [w, h] = [0.4 + random() * 0.35, 0.5 + random() * 0.6];
    const at = [x, deck + 1.75 - h / 2, z + w / 2];
    core.set({ piece: pieces.add({ kind: 'cloth', at, size: [0.1, h, w], mass: 0.4, building: b.id }), middle: at, color: pick(CLOTHES, random), kind: KIND.cloth, shade: 1 });
    core.sheet((s, t) => [x + 0.06 * Math.sin(s * 9 + z) * t, deck + 1.77 - t * h, z + s * w], 6, 4, { both: true });
  }
}
