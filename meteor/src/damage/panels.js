// Runs while loading, over millions of corners before the engine has made its loops fast. So a corner is looked at once,
// and only a triangle that a line really crosses is taken apart.
import { randomFrom } from '../ground/noise.js';
import { isRuin } from './rubble.js';
import { fallsAt, grainOf } from './walls.js';

// Coarse for the floors, which are whole storeys of up to 43 m: finer ones would not fit in MOST_PIECES.
const STIFF = { roof: { wide: 2.1, axes: [0, 2], skew: 0.12 }, lid: { wide: 3.4, axes: [0, 2], skew: 0.12 } };
// Cannot fall as one rod: up to 43 m of pipe, wire or concrete strip in one piece.
const LONG = new Set(['cable', 'pipe', 'column', 'fittings', 'trim']);
const ROD = { wide: 2.6, axes: [0, 1, 2], skew: 0 };
const LONGEST = 4;
const ON_LINE = 2e-4;
const UNEVEN = 0.16;
// What is smaller would fall as a crumb of its own, so it stays with its neighbour.
const LEAST_AREA = 0.05;
const LEAST_LONG = 0.45;

// The box of everything drawn under a piece, from its place: a falling piece is landed by it.
function boxesFor(writers, pieces, wanted) {
  for (const writer of writers) {
    if (!writer.corners) continue;
    const { position, piece } = writer.raw;
    const at = position.data;
    for (let i = 0, n = writer.corners; i < n; i++) {
      const id = piece.data[i];
      if (!wanted[id]) continue;
      const own = pieces.list[id];
      const box = (own.box ??= [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2];
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (z < box[2]) box[2] = z;
      if (x > box[3]) box[3] = x;
      if (y > box[4]) box[4] = y;
      if (z > box[5]) box[5] = z;
    }
  }
}

const panelOf = ({ kind, box }) => STIFF[kind] ?? (LONG.has(kind) && Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) > LONGEST ? ROD : null);

// Lines at uneven places and aslant, or the panels of a roof show as a chess board when it comes down.
function latticeOf(own) {
  const { wide, axes, skew } = panelOf(own);
  const random = randomFrom(own.id * 97 + 3);
  const families = [];
  for (const axis of axes) {
    const low = own.at[axis] + own.box[axis];
    const long = own.box[axis + 3] - own.box[axis];
    const count = Math.round(long / wide);
    if (count < 2) continue;
    const other = axis ? 0 : 2;
    const slant = (random() - 0.5) * 2 * skew;
    const lines = Array.from({ length: count - 1 }, (_, k) => low + ((k + 1 + (random() - 0.5) * 2 * UNEVEN) * long) / count);
    families.push({ axis, other, slant, middle: own.at[other], lines });
  }
  return families;
}

const valueOf = (family, p) => p[family.axis] + family.slant * (p[family.other] - family.middle);

function cellKey(families, x, y, z) {
  let key = 0;
  for (let f = 0; f < families.length; f++) {
    const { axis, slant, middle, lines } = families[f];
    const value = axis === 0 ? x + slant * (z - middle) : axis === 1 ? y + slant * (x - middle) : z + slant * (x - middle);
    let k = 0;
    while (k < lines.length && value > lines[k]) k++;
    key = key * 64 + k;
  }
  return key;
}

// A corner is eleven numbers: place, normal with its shade, and the look with its kind.
const WIDTH = 11;
function between(a, b, t) {
  const out = new Array(WIDTH);
  for (let k = 0; k < WIDTH; k++) out[k] = a[k] + (b[k] - a[k]) * t;
  const size = Math.sqrt(out[3] * out[3] + out[4] * out[4] + out[5] * out[5]) || 1;
  for (let k = 3; k < 6; k++) out[k] *= 127 / size;
  return out;
}

function halves(poly, family, line) {
  const low = [];
  const high = [];
  const off = poly.map((p) => {
    const d = valueOf(family, p) - line;
    return Math.abs(d) < ON_LINE ? 0 : d;
  });
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    if (off[i] <= 0) low.push(poly[i]);
    if (off[i] >= 0) high.push(poly[i]);
    if (off[i] * off[j] < 0) {
      const cut = between(poly[i], poly[j], off[i] / (off[i] - off[j]));
      low.push(cut);
      high.push(cut);
    }
  }
  return [low, high];
}

function clip(poly, families, depth, key, out) {
  if (depth === families.length) {
    out.push({ key, poly });
    return;
  }
  const family = families[depth];
  const { lines } = family;
  let rest = poly;
  for (let k = 0; k < lines.length; k++) {
    let least = Infinity;
    let most = -Infinity;
    for (const p of rest) {
      const v = valueOf(family, p);
      if (v < least) least = v;
      if (v > most) most = v;
    }
    if (least >= lines[k] - ON_LINE) continue;
    if (most <= lines[k] + ON_LINE) {
      clip(rest, families, depth + 1, key * 64 + k, out);
      return;
    }
    const [low, high] = halves(rest, family, lines[k]);
    if (low.length >= 3) clip(low, families, depth + 1, key * 64 + k, out);
    rest = high;
    if (rest.length < 3) return;
  }
  clip(rest, families, depth + 1, key * 64 + lines.length, out);
}

const area = (a, b, c) => {
  const px = b[0] - a[0], py = b[1] - a[1], pz = b[2] - a[2];
  const qx = c[0] - a[0], qy = c[1] - a[1], qz = c[2] - a[2];
  const x = py * qz - pz * qy, y = pz * qx - px * qz, z = px * qy - py * qx;
  return Math.sqrt(x * x + y * y + z * z) / 2;
};

function cellOf(one, key, cells) {
  let n = one.cells.get(key);
  if (n === undefined) {
    n = cells.length;
    one.cells.set(key, n);
    cells.push({ low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity], area: 0, id: -1, into: null });
  }
  return n;
}

function grow(cell, x, y, z) {
  const low = cell.low, high = cell.high;
  if (x < low[0]) low[0] = x;
  if (y < low[1]) low[1] = y;
  if (z < low[2]) low[2] = z;
  if (x > high[0]) high[0] = x;
  if (y > high[1]) high[1] = y;
  if (z > high[2]) high[2] = z;
}

function joinSlivers(all, wide) {
  const sliver = (c) => c.area < LEAST_AREA || Math.max(c.high[0] - c.low[0], c.high[1] - c.low[1], c.high[2] - c.low[2]) < LEAST_LONG;
  const firm = all.filter((c) => !sliver(c));
  for (const cell of all) {
    if (!sliver(cell)) continue;
    let near = wide * 1.5;
    for (const other of firm) {
      const off = Math.hypot(...cell.low.map((v, k) => (v + cell.high[k] - other.low[k] - other.high[k]) / 2));
      if (off < near) [cell.into, near] = [other, off];
    }
  }
  for (const cell of all) {
    if (!cell.into) continue;
    grow(cell.into, ...cell.low);
    grow(cell.into, ...cell.high);
    cell.into.area += cell.area;
  }
  return all.filter((c) => !c.into);
}

// Sorts the triangles of one writer into cells: whole ones keep their corners, crossed ones are cut into new ones.
function sorted(writer, pieces, which, cut, cells) {
  const { position, normal, look, piece, index } = writer.raw;
  const places = position.data;
  const count = writer.corners;
  const home = new Int32Array(count).fill(-1);
  const kept = new Uint32Array(index.used);
  const found = [];
  let used = 0;
  const cornerCell = (i, one) => {
    if (home[i] >= 0) return home[i];
    const at = pieces.list[piece.data[i]].at;
    const x = places[i * 3] + at[0], y = places[i * 3 + 1] + at[1], z = places[i * 3 + 2] + at[2];
    home[i] = cellOf(one, cellKey(one.families, x, y, z), cells);
    grow(cells[home[i]], x, y, z);
    return home[i];
  };
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  const read = (out, i) => {
    out[0] = places[i * 3];
    out[1] = places[i * 3 + 1];
    out[2] = places[i * 3 + 2];
    return out;
  };
  for (let t = 0; t < index.used; t += 3) {
    const i = index.data[t], j = index.data[t + 1], k = index.data[t + 2];
    const n = which[piece.data[i]];
    if (n) {
      const one = cut[n - 1];
      const first = cornerCell(i, one);
      if (first !== cornerCell(j, one) || first !== cornerCell(k, one)) {
        const { at } = pieces.list[piece.data[i]];
        const poly = [i, j, k].map((v) => [
          places[v * 3] + at[0], places[v * 3 + 1] + at[1], places[v * 3 + 2] + at[2],
          normal.data[v * 4], normal.data[v * 4 + 1], normal.data[v * 4 + 2], normal.data[v * 4 + 3],
          look.data[v * 4], look.data[v * 4 + 1], look.data[v * 4 + 2], look.data[v * 4 + 3],
        ]);
        const out = [];
        clip(poly, one.families, 0, 0, out);
        for (const { key, poly: ring } of out) {
          const at = cellOf(one, key, cells);
          for (const p of ring) grow(cells[at], p[0], p[1], p[2]);
          for (let q = 1; q < ring.length - 1; q++) cells[at].area += area(ring[0], ring[q], ring[q + 1]);
          found.push({ at, ring });
        }
        continue;
      }
      cells[first].area += area(read(a, i), read(b, j), read(c, k));
    }
    kept[used++] = i;
    kept[used++] = j;
    kept[used++] = k;
  }
  return { writer, home, found, keep: kept.subarray(0, used) };
}

/** Cuts the stiff plates and long rods of the ruins into pieces of their own, where nothing is seen of it before they move. */
export function cutParts(writers, pieces, from, buildings) {
  const ruin = new Set(buildings.filter(isRuin).map((b) => b.id));
  const wanted = new Uint8Array(pieces.list.length);
  for (let id = from; id < pieces.list.length; id++) {
    const own = pieces.list[id];
    if (own.falls !== undefined && ruin.has(own.building)) wanted[id] = 1;
  }
  boxesFor(writers, pieces, wanted);

  const which = new Int32Array(pieces.list.length);
  const cut = [];
  for (let id = from; id < wanted.length; id++) {
    const own = pieces.list[id];
    if (!wanted[id] || !own.box || !panelOf(own)) continue;
    const families = latticeOf(own);
    if (families.length) which[id] = cut.push({ id, families, wide: panelOf(own).wide, cells: new Map() });
  }
  if (!cut.length) return;

  // All corners first and each piece's centre after, because a panel's place is the middle of what fell into it.
  const cells = [];
  const parts = writers.map((writer) => (writer.corners ? sorted(writer, pieces, which, cut, cells) : null));
  const before = cut.map(({ id }) => pieces.list[id].at);

  for (const [n, { id, wide, cells: own }] of cut.entries()) {
    const parent = pieces.list[id];
    const { kind, mass, building, on, falls: front } = parent;
    const tint = parent.tint ?? grainOf(before[n]);
    const made = joinSlivers([...own.values()].map((at) => cells[at]), wide);
    const whole = made.reduce((sum, c) => sum + c.area, 0) || 1;
    for (const [m, cell] of made.entries()) {
      const middle = cell.low.map((v, k) => (v + cell.high[k]) / 2);
      const size = cell.high.map((v, k) => v - cell.low[k]);
      const share = (mass * cell.area) / whole;
      if (m) cell.id = pieces.add({ kind, at: middle, size, mass: share, building });
      else {
        pieces.reshape(id, middle, size, share);
        cell.id = id;
      }
      // The same grain as before the cut, or the panels would each show another piece of the texture.
      pieces.tint(cell.id, tint);
      // What is torn off a wall goes no later than it did whole, or it would hang where its wall was.
      Object.assign(pieces.list[cell.id], { falls: on ? Math.min(front, fallsAt(middle)) : fallsAt(middle), on, box: [...size.map((v) => -v / 2), ...size.map((v) => v / 2)] });
    }
  }

  // Only writers that were cut, because glass and print carry values of their own for each corner that are not moved here.
  const moved = new Map(cut.map(({ id }, n) => [id, before[n]]));
  for (const part of parts) {
    if (part && (part.found.length || part.home.some((v) => v >= 0))) rewrite(part, pieces, cells, moved);
  }
}

// Drops the corners that no triangle uses any more, or the card would carry every plate twice. Moved down in place,
// because new arrays for the whole town took most of the time of the cut.
function compact({ position, normal, look, piece }, count, keep, home, pieces, cells, moved) {
  const number = new Int32Array(count);
  for (let n = 0; n < keep.length; n++) number[keep[n]] = 1;
  const p = position.data, nrm = normal.data, lk = look.data, own = piece.data;
  let kept = 0;
  for (let i = 0; i < count; i++) {
    if (!number[i]) continue;
    const to = kept++;
    number[i] = to;
    let id = own[i];
    let x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    if (home[i] >= 0) {
      const cell = cells[home[i]].into ?? cells[home[i]];
      const was = moved.get(id);
      id = cell.id;
      const middle = pieces.list[id].at;
      x += was[0] - middle[0];
      y += was[1] - middle[1];
      z += was[2] - middle[2];
    }
    p[to * 3] = x;
    p[to * 3 + 1] = y;
    p[to * 3 + 2] = z;
    nrm[to * 4] = nrm[i * 4];
    nrm[to * 4 + 1] = nrm[i * 4 + 1];
    nrm[to * 4 + 2] = nrm[i * 4 + 2];
    nrm[to * 4 + 3] = nrm[i * 4 + 3];
    lk[to * 4] = lk[i * 4];
    lk[to * 4 + 1] = lk[i * 4 + 1];
    lk[to * 4 + 2] = lk[i * 4 + 2];
    lk[to * 4 + 3] = lk[i * 4 + 3];
    own[to] = id;
  }
  for (let n = 0; n < keep.length; n++) keep[n] = number[keep[n]];
  return kept;
}

function rewrite({ writer, home, found, keep }, pieces, cells, moved) {
  const { position, normal, look, piece, index } = writer.raw;
  let total = compact(writer.raw, writer.corners, keep, home, pieces, cells, moved);
  let most = 0;
  for (let n = 0; n < found.length; n++) most += found[n].ring.length;
  position.used = total * 3;
  normal.used = look.used = total * 4;
  piece.used = total;
  const places = position.room(most * 3), normals = normal.room(most * 4), looks = look.room(most * 4), owners = piece.room(most);
  // A table of its own, because a Map with a key for each corner took seconds of the loading.
  const mask = (2 << Math.ceil(Math.log2(most + 1))) - 1;
  const seen = new Int32Array(mask + 1);
  const corner = new Int32Array(8);
  const triangles = [];
  const ids = [];
  for (let n = 0; n < found.length; n++) {
    const { at, ring } = found[n];
    const { id } = cells[at].into ?? cells[at];
    const middle = pieces.list[id].at;
    for (let v = 0; v < ring.length; v++) {
      const p = ring[v];
      const x = Math.fround(p[0] - middle[0]), y = Math.fround(p[1] - middle[1]), z = Math.fround(p[2] - middle[2]);
      for (let k = 0; k < 8; k++) corner[k] = Math.round(p[k + 3]);
      let hash = Math.imul(id, 0x2545f491) ^ Math.imul(Math.round(x * 4000), 0x5bd1e995) ^ Math.imul(Math.round(y * 4000), 0x1b873593) ^ Math.imul(Math.round(z * 4000), 0x27d4eb2f);
      hash ^= Math.imul(corner[0] + 256 * corner[1] + 65536 * corner[2] + 16777216 * corner[7], 0x165667b1);
      let slot = (hash ^ (hash >>> 15)) & mask;
      let made = seen[slot] - 1;
      while (made >= 0 && !(owners[made] === id && Math.abs(places[made * 3] - x) < 5e-4 && Math.abs(places[made * 3 + 1] - y) < 5e-4 && Math.abs(places[made * 3 + 2] - z) < 5e-4
        && normals[made * 4] === corner[0] && normals[made * 4 + 1] === corner[1] && normals[made * 4 + 2] === corner[2] && normals[made * 4 + 3] === corner[3] && looks[made * 4 + 3] === corner[7])) {
        slot = (slot + 1) & mask;
        made = seen[slot] - 1;
      }
      if (made < 0) {
        made = total++;
        seen[slot] = made + 1;
        places[made * 3] = x;
        places[made * 3 + 1] = y;
        places[made * 3 + 2] = z;
        for (let k = 0; k < 4; k++) {
          normals[made * 4 + k] = corner[k];
          looks[made * 4 + k] = corner[k + 4];
        }
        owners[made] = id;
      }
      ids[v] = made;
    }
    for (let k = 1; k < ring.length - 1; k++) {
      if (ids[0] === ids[k] || ids[k] === ids[k + 1] || ids[0] === ids[k + 1] || area(ring[0], ring[k], ring[k + 1]) < 1e-6) continue;
      triangles.push(ids[0], ids[k], ids[k + 1]);
    }
  }
  position.used = total * 3;
  normal.used = look.used = total * 4;
  piece.used = total;
  const length = keep.length + triangles.length;
  index.used = 0;
  const list = index.room(length);
  list.set(keep);
  list.set(triangles, keep.length);
  index.used = length;
}
