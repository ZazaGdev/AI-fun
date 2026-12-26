import { ShapeUtils, Vector2 } from 'three/webgpu';
import { arrivalAt } from '../blast/blast.js';
import { DEEP } from '../city/facade.js';
import { HIT } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { unit } from '../city/writer.js';
import { KIND } from '../materials/solid.js';
import { BOARD, THIN, areaOf, breakLine, capLine, clipSlabs, band, contour, convex, cutBoards, cutPlate, half, lineAt, lowest, rect, runsOf, slabsOfRing, thickness, under } from './shatter.js';

const MATERIALS = {
  brick: { thick: 0.22, heavy: 1800, broken: [[0.46, 0.21, 0.13], [0.4, 0.17, 0.1], [0.5, 0.27, 0.17], [0.55, 0.5, 0.42]], kind: KIND.brick },
  concrete: { thick: 0.22, heavy: 2300, broken: [[0.4, 0.39, 0.35], [0.34, 0.33, 0.3], [0.47, 0.44, 0.39]], kind: KIND.concrete },
  timber: { thick: 0.12, heavy: 600, broken: [[0.55, 0.4, 0.23], [0.42, 0.29, 0.16], [0.62, 0.48, 0.3]], kind: KIND.planks },
};
export const ROOM_PAINTS = [[0.56, 0.5, 0.4], [0.4, 0.48, 0.5], [0.58, 0.42, 0.32], [0.48, 0.52, 0.38], [0.62, 0.6, 0.54], [0.54, 0.34, 0.3], [0.34, 0.4, 0.5]];
const ROOM_SHADE = 0.66;
// Shards lie this far over each other, or the edges between them would show as bright points.
const LAP = 0.002;
const TINY = 0.05;
const SHARED = -0.55;

export const fallsAt = ([x, , z]) => arrivalAt(Math.hypot(x - HIT.x, z - HIT.z));

export const materialOf = (b) => (b.family === 'timber' || b.family === 'kiosk' ? 'timber' : b.family === 'block' ? 'concrete' : 'brick');

// The colour a piece is read with is taken from the place of its house, so a shard keeps the texture of the wall it was.
export const grainOf = ([x, y, z]) => {
  const dot = Math.fround(x) * Math.fround(0.371) + Math.fround(y) * Math.fround(0.713) + Math.fround(z) * Math.fround(0.527);
  return [dot - Math.floor(dot), 0, -5];
};

export function createWreck(kit, b, style, fate) {
  const { pieces, core } = kit;
  const material = materialOf(b);
  const { thick, heavy, broken, kind: brokenKind } = MATERIALS[material];
  // A heap is gone inside the fireball before anybody can follow one of its parts, so its parts may be large and rough.
  const heap = fate.ring === 'heap';
  const rough = heap ? { most: 3, run: 2, span: 2, tall: 10 } : { most: 2, run: 1.3, span: 1, tall: 5 };

  // What was drawn as part of the house keeps the house's texture, or it would change its look before the hit.
  const grain = grainOf([(b.x0 + b.x1) / 2, b.ground + b.height / 2, (b.z0 + b.z1) / 2]);
  const asHouse = (id) => pieces.tint(id, grain);

  const mark = (id, on = null) => {
    const piece = pieces.list[id];
    piece.falls = fallsAt(piece.at);
    if (on) piece.on = on;
    return id;
  };

  function face(it, side) {
    const random = randomFrom(b.id * 977 + side * 131 + 5);
    const at = it.at;
    const [tx, tz] = it.side.t;
    const { nx, nz, long } = it;
    const middleLine = (u) => (u <= 0 || u >= long ? 0 : -thick / 2);
    const standsAt = (u) => {
      const [x, , z] = at(u, 0, middleLine(u));
      return fate.standsTo(x, z);
    };
    let line = breakLine(material, standsAt, long, b.height, random);
    const regions = [];

    function hole(region, [a, c, d, e]) {
      region.holes.push([a, c, d, e]);
      // What is over an opening has nothing under it unless both sides of the opening reach its top.
      if (Math.min(lineAt(line, a - 0.05), lineAt(line, c + 0.05)) < e - 0.01) line = capLine(line, a, c, d);
    }
    const stands = (u0, u1, v) => lowest(line, Math.max(0, u0), Math.min(long, u1)) >= v - 0.005;

    const behind = ([u0, u1, v0, v1]) => Math.min(...[u0, (u0 + u1) / 2, u1].map((u) => fallsAt(at(u, (v0 + v1) / 2, 0))));

    function tie(box, write, torn = false) {
      const [u0, u1, , v1] = box;
      const from = pieces.list.length;
      const out = write();
      const gone = torn || !stands(u0 + 0.01, u1 - 0.01, v1);
      for (let id = from; id < pieces.list.length; id++) {
        const piece = pieces.list[id];
        piece.on = [side, ...box];
        if (gone) piece.falls = Math.min(fallsAt(piece.at), behind(box));
      }
      return out;
    }

    function unless(kindName, box, mass, torn = false) {
      const [u0, u1, v0, v1] = box;
      if (!torn && stands(u0 + 0.01, u1 - 0.01, v1)) return undefined;
      const made = tie(box, () => it.piece(kindName, [u0, u1, v0, v1, 0, 0.1], mass), true);
      asHouse(made.piece);
      return made;
    }

    const platesOf = ({ rect: [u0, u1, v0, v1], holes }) => {
      const out = [];
      let from = u0;
      for (const [a, c, d, e] of [...holes].sort((p, q) => p[0] - q[0])) {
        out.push([from, a, v0, v1], [a, c, v0, Math.min(d, v1)], [a, c, Math.max(e, v0), v1]);
        from = c;
      }
      out.push([from, u1, v0, v1]);
      return out.filter(([a, c, d, e]) => c - a > 0.003 && e - d > 0.003);
    };

    const same = (a, v) => Math.abs(a - v) < 1e-3;
    const onHole = (region, p, q) => {
      if (!region.holes.length) return null;
      const pu = p[0];
      const pv = p[1];
      const mu = (pu + q[0]) / 2;
      const mv = (pv + q[1]) / 2;
      for (let i = 0; i < region.holes.length; i++) {
        const hole = region.holes[i];
        if (same(pu, q[0]) && (same(pu, hole[0]) || same(pu, hole[1])) && mv > hole[2] - 1e-3 && mv < hole[3] + 1e-3) return 'side';
        if (same(pv, q[1]) && mu > hole[0] - 1e-3 && mu < hole[1] + 1e-3) {
          if (same(pv, hole[3])) return 'top';
          if (same(pv, hole[2])) return 'side';
        }
      }
      return null;
    };

    // Sides of a polygon end where an opening begins, so that each part is wholly a reveal or wholly a break.
    const split = (region, ring) => {
      const out = [];
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i];
        const q = ring[(i + 1) % ring.length];
        const upright = Math.abs(p[0] - q[0]) < 1e-3;
        const k = upright ? 1 : 0;
        const low = Math.min(p[k], q[k]) + 1e-3;
        const high = Math.max(p[k], q[k]) - 1e-3;
        let stops = null;
        const stop = (s) => {
          if (s > low && s < high && !stops?.includes(s)) (stops ??= []).push(s);
        };
        if (upright || Math.abs(p[1] - q[1]) < 1e-3) for (const h of region.holes) {
          stop(h[upright ? 2 : 0]);
          stop(h[upright ? 3 : 1]);
        }
        // And where the mitre of a corner begins, or a side would fold over behind itself.
        if (!upright) {
          stop(thick);
          stop(long - thick);
        }
        let from = p;
        if (stops) for (const s of stops.sort((a, c) => (q[k] > p[k] ? a - c : c - a))) {
          const to = upright ? [p[0], s] : [s, p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0])];
          out.push([from, to]);
          from = to;
        }
        out.push([from, q]);
      }
      return out;
    };

    const clampIn = (u) => Math.min(long - thick, Math.max(thick, u));

    // Written without small arrays, because every corner of every part passes here while the page loads.
    function swell(ring) {
      const count = ring.length;
      const out = new Array(count);
      let [from, p] = [ring[count - 1], ring[0]];
      let size = Math.sqrt((p[0] - from[0]) ** 2 + (p[1] - from[1]) ** 2) || 1;
      let mu = (p[1] - from[1]) / size;
      let mv = (from[0] - p[0]) / size;
      for (let i = 0; i < count; i++) {
        p = ring[i];
        const to = ring[(i + 1) % count];
        size = Math.sqrt((to[0] - p[0]) ** 2 + (to[1] - p[1]) ** 2) || 1;
        const nu = (to[1] - p[1]) / size;
        const nv = (p[0] - to[0]) / size;
        const reach = LAP / Math.max(0.5, 1 + mu * nu + mv * nv);
        out[i] = [p[0] + (mu + nu) * reach, p[1] + (mv + nv) * reach];
        mu = nu;
        mv = nv;
      }
      return out;
    }

    function sheet(ring, place, normal, outward, shadeAt) {
      const count = ring.length;
      if (count < 3) return;
      const ids = new Array(count);
      const corner = (t) => (ids[t] ??= core.point(place(ring[t]), normal, shadeAt(ring[t][1])));
      const draw = (a, c, d) => {
        const p = ring[a];
        const q = ring[c];
        const r = ring[d];
        const turn = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        if (Math.abs(turn) < 2e-5) return;
        // Seen from outside, u runs to the right, so a ring that turns left there has to be given the other way round.
        const i = corner(a);
        const j = corner(c);
        const k = corner(d);
        if ((turn > 0) === (outward > 0)) core.triangle(i, k, j);
        else core.triangle(i, j, k);
      };
      // Nearly every part is convex, and triangulating them all by ear was a large share of the loading time.
      if (convex(ring)) for (let i = 1; i < count - 1; i++) draw(0, i, i + 1);
      else for (const [a, c, d] of ShapeUtils.triangulateShape(ring.map(([u, v]) => new Vector2(u, v)), [])) draw(a, c, d);
    }

    function strip(corners, toward, shades) {
      const list = corners.filter((p, i) => Math.hypot(...p.map((v, k) => v - corners[(i + corners.length - 1) % corners.length][k])) > 5e-4);
      if (list.length < 3) return;
      const kept = shades.filter((_, i) => list.includes(corners[i]));
      const normal = facing(list, toward);
      if (normal) core.quad(list, normal, kept);
    }

    // The sides of falling parts share the corners between them, because they are a quarter of the town's corners.
    function sides(faces, share) {
      const count = faces.length;
      const joins = faces.map((one, i) => {
        const before = faces[(i + count - 1) % count];
        return share && count > 2 && !one.mitred && !before.mitred && Math.hypot(before.q[0] - one.p[0], before.q[1] - one.p[1]) < 1e-6
          && before.normal[0] * one.normal[0] + before.normal[1] * one.normal[1] + before.normal[2] * one.normal[2] > SHARED;
      });
      const between = (one, other) => unit([one.normal[0] + other.normal[0], one.normal[1] + other.normal[1], one.normal[2] + other.normal[2]]);
      let first = null;
      let last = null;
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        const { quad: [a, b, c, d], normal } = faces[i];
        let start = last;
        if (!i || !joins[i]) {
          const n = joins[i] ? between(faces[i], faces[count - 1]) : normal;
          start = [core.point(a, n, 0.92), core.point(b, n, 0.7)];
        }
        first ??= start;
        if (i && !next && joins[0]) last = first;
        else {
          const n = joins[next] ? between(faces[i], faces[next]) : normal;
          last = [core.point(d, n, 0.92), core.point(c, n, 0.7)];
        }
        const [px, py, pz, qx, qy, qz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2], d[0] - b[0], d[1] - b[1], d[2] - b[2]];
        const flip = (py * qz - pz * qy) * normal[0] + (pz * qx - px * qz) * normal[1] + (px * qy - py * qx) * normal[2] < 0;
        const [ai, bi] = start;
        const [di, ci] = last;
        if (flip) {
          core.triangle(ai, ci, bi);
          core.triangle(ai, di, ci);
        } else {
          core.triangle(ai, bi, ci);
          core.triangle(ai, ci, di);
        }
      }
    }

    function facing([a, c, d], toward) {
      const px = c[0] - a[0];
      const py = c[1] - a[1];
      const pz = c[2] - a[2];
      const qx = d[0] - a[0];
      const qy = d[1] - a[1];
      const qz = d[2] - a[2];
      const x = py * qz - pz * qy;
      const y = pz * qx - px * qz;
      const z = px * qy - py * qx;
      const length = Math.sqrt(x * x + y * y + z * z);
      if (length < 1e-6) return null;
      const share = (x * toward[0] + y * toward[1] + z * toward[2] < 0 ? -1 : 1) / length;
      return [x * share, y * share, z * share];
    }

    function boards(shape, shade, falling) {
      const [, , bottom, top] = boundsOf(shape.slabs);
      const lap = (v, k) => 0.026 * (1 - (v / BOARD - k)) + 0.002;
      const out = [nx * 0.988, 0.155, nz * 0.988];
      for (let k = Math.floor(bottom / BOARD + 1e-4); k * BOARD < top - 1e-3; k++) {
        const low = k * BOARD;
        const high = (k + 1) * BOARD;
        for (const run of runsOf(band(shape.slabs, low, high))) {
          const outline = contour(run);
          if (outline.length < 3) continue;
          sheet(swell(outline), ([u, v]) => at(u, v, lap(v, k)), out, 1, (v) => shade * (1 - 0.28 * Math.min(1, Math.max(0, (v - low) / BOARD))));
          if (falling) continue;
          for (const [p, q] of split(shape.region, outline)) {
            if (Math.abs(p[1] - low) > 1e-4 || Math.abs(q[1] - low) > 1e-4 || q[0] - p[0] < 1e-3) continue;
            core.quad([at(p[0], low, 0), at(q[0], low, 0), at(q[0], low, lap(low, k)), at(p[0], low, lap(low, k))], [0, -1, 0], [0.3, 0.3, 0.3, 0.3]);
          }
        }
      }
    }

    function solid(shape, owner, falling) {
      const { region, slabs } = shape;
      const ring = shape.outline ?? contour(slabs);
      if (ring.length < 3) return;
      const [, , v0, v1] = region.rect;
      const paint = { color: region.color, kind: region.kind };
      core.set({ ...owner, ...paint, shade: 1 });
      const shadeAt = shape.shadeAt ?? (() => 1);
      const mid = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
      const swollen = swell(ring);
      if (b.detailed && region.kind === KIND.siding) boards(shape, 1, falling);
      else sheet(swollen, ([u, v]) => at(u, v, 0), [nx, 0, nz], 1, shadeAt);

      const inside = region.back ?? { color: ROOM_PAINTS[(b.id + Math.floor(mid / 3.3) * 3 + Math.floor((v0 + 0.3) / 3)) % ROOM_PAINTS.length], kind: KIND.plaster, shade: ROOM_SHADE };
      core.set({ color: inside.color, kind: inside.kind, shade: inside.shade });
      // Cut off at the mitre and not pushed in, because points pushed together turn triangles over.
      const clear = swollen.every(([u]) => u >= thick && u <= long - thick);
      sheet(clear ? swollen : half(half(swollen, [1, 0], thick, -1), [1, 0], long - thick, 1), ([u, v]) => at(u, v, -thick), [-nx, 0, -nz], -1, () => inside.shade);

      const raw = broken[Math.floor(random() * broken.length)];
      const breaks = [];
      for (const [p, q] of split(region, ring)) {
        const reveal = onHole(region, p, q);
        const [du, dv] = [q[0] - p[0], q[1] - p[1]];
        const length = Math.hypot(du, dv);
        if (length < 1e-3) continue;
        const [ou, ov] = [dv / length, -du / length];
        if (!falling && !reveal) {
          const flat = Math.abs(dv) < 1e-4 && (Math.abs(p[1] - v0) < 1e-4 || (Math.abs(p[1] - v1) < 1e-4 && v1 < b.height - 0.01));
          if (flat && lineAt(line, (p[0] + q[0]) / 2) > p[1] + 0.001) continue;
          const upright = Math.abs(du) < 1e-4 && p[0] > 0.001 && p[0] < long - 0.001;
          if (upright && lineAt(line, p[0], ou) >= Math.max(p[1], q[1]) - 0.001) continue;
        }
        const deep = reveal ? Math.max(DEEP, thick) : thick;
        const back = ([u, v]) => at(reveal && deep !== thick ? u : clampIn(u), v, -deep);
        const toward = [ou * tx, ov, ou * tz];
        if (reveal) {
          core.set(paint);
          const [near, far] = reveal === 'top' ? [0.7, 0.4] : [0.95, 0.5];
          strip([at(p[0], p[1], 0), back(p), back(q), at(q[0], q[1], 0)], toward, [near, far, far, near]);
        } else {
          const quad = [at(p[0], p[1], 0), back(p), back(q), at(q[0], q[1], 0)];
          const normal = facing([quad[0], quad[1], quad[2]], toward) ?? facing([quad[0], quad[2], quad[3]], toward);
          const mitred = Math.min(p[0], q[0]) < thick - 1e-3 || Math.max(p[0], q[0]) > long - thick + 1e-3;
          if (normal) breaks.push({ p, q, quad, normal, mitred });
        }
      }
      core.set({ color: raw, kind: brokenKind });
      sides(breaks, falling);
    }

    function boundsOf(slabs) {
      let bottom = Infinity;
      let top = -Infinity;
      for (const [, , l0, l1, h0, h1] of slabs) {
        bottom = Math.min(bottom, l0, l1);
        top = Math.max(top, h0, h1);
      }
      return [slabs[0][0], slabs.at(-1)[1], bottom, top];
    }
    // Not Math.hypot, which is many times slower and is asked about every pair of parts on a wall.
    const gap = (one, other) => {
      const across = Math.max(0, other[0] - one[1], one[0] - other[1]);
      const up = Math.max(0, other[2] - one[3], one[2] - other[3]);
      return Math.sqrt(across * across + up * up);
    };
    const joined = ([a, c, d, e], [p, q, r, s]) => [Math.min(a, p), Math.max(c, q), Math.min(d, r), Math.max(e, s)];

    function gather(loose, scraps) {
      const groups = [];
      for (const one of loose.sort((a, b) => a.box[0] - b.box[0] || a.box[2] - b.box[2])) {
        const grain = one.region.owner.piece;
        const fits = groups.find((group) => {
          if (group.grain !== grain || gap(group.box, one.box) > 0.02) return false;
          const [u0, u1, v0, v1] = joined(group.box, one.box);
          return u1 - u0 <= rough.most && v1 - v0 <= rough.most && group.parts.some((part) => gap(part.box, one.box) < 0.02);
        });
        if (fits) {
          fits.parts.push(one);
          fits.box = joined(fits.box, one.box);
        } else groups.push({ grain, box: one.box, parts: [one] });
      }
      for (let i = 0; i < groups.length; i++) {
        for (let j = groups.length - 1; j > i; j--) {
          const [one, other] = [groups[i], groups[j]];
          if (one.grain !== other.grain || gap(one.box, other.box) > 0.02) continue;
          const [u0, u1, v0, v1] = joined(one.box, other.box);
          if (u1 - u0 > rough.most || v1 - v0 > rough.most ||!one.parts.some((a) => other.parts.some((c) => gap(a.box, c.box) < 0.02))) continue;
          one.parts.push(...other.parts);
          one.box = [u0, u1, v0, v1];
          groups.splice(j, 1);
        }
      }
      for (const scrap of scraps) {
        const grain = scrap.region.owner.piece;
        let best = null;
        let near = 0.3;
        for (const group of groups) {
          const off = gap(group.box, scrap.box);
          if (group.grain === grain && off < near) [best, near] = [group, off];
        }
        if (best) {
          best.parts.push(scrap);
          best.box = joined(best.box, scrap.box);
        } else if (scrap.area > 4e-3) groups.push({ grain, box: scrap.box, parts: [scrap] });
      }
      return groups;
    }

    function write() {
      const loose = [];
      const scraps = [];
      const coarse = under(line, long, rough.span);
      for (const region of regions) {
        for (const plate of platesOf(region)) {
          const [a, c, d, e] = plate;
          const whole = slabsOfRing(rect(a, c, d, e));
          const sill = region.holes.find(([p, q, r]) => Math.abs(p - a) < 1e-4 && Math.abs(q - c) < 1e-4 && Math.abs(r - e) < 1e-4);
          const shadeAt = sill ? (v) => 1 - 0.25 * Math.min(1, Math.max(0, (v - d) / (e - d))) : null;
          for (const run of runsOf(clipSlabs(whole, line, false))) solid({ region, slabs: run, shadeAt }, region.owner, false);
          if (areaOf(clipSlabs(whole, line, true)) < 1e-4) continue;
          // Cut from where the line is lowest, because cutting the wall that stays only to throw it away cost loading time.
          const foot = Math.max(d, lowest(coarse, a, c));
          const shards = material === 'timber' ? cutBoards([a, c, foot, e], random, rough) : cutPlate(rect(a, c, foot, e), random, rough);
          for (const shard of shards) {
            const own = slabsOfRing(shard);
            if (areaOf(clipSlabs(own, line, true)) < 0.001) continue;
            for (const run of runsOf(clipSlabs(own, coarse, true))) {
              const one = { region, slabs: run, shadeAt, box: boundsOf(run), area: areaOf(run) };
              one.outline = contour(run);
              (one.area < TINY || thickness(one.outline) < THIN ? scraps : loose).push(one);
            }
          }
        }
      }
      for (const group of gather(loose, scraps)) {
        const [u0, u1, v0, v1] = group.box;
        const area = group.parts.reduce((sum, one) => sum + one.area, 0);
        const { piece, middle } = it.piece('shard', [u0, u1, v0, v1, -thick, 0], area * thick * heavy);
        mark(piece, [side, u0, u1, v0, v1]);
        pieces.tint(piece, grainOf(pieces.list[group.grain].at));
        for (const one of group.parts) solid(one, { piece, middle }, true);
      }
    }

    return {
      side, long, stands, tie, unless, hole, write,
      place: (id) => pieces.list[id].at,
      standing: (u0, u1) => lowest(line, Math.max(0, u0), Math.min(long, u1)),
      add(region) {
        const one = { holes: [], kind: style.kind, color: style.wall, ...region };
        regions.push(one);
        return one;
      },
    };
  }

  return {
    face,
    mark,
    doomed(write) {
      const from = pieces.list.length;
      const out = write();
      for (let id = from; id < pieces.list.length; id++) mark(id);
      return out;
    },
    lid(box, mass) {
      const [x0, y0, z0, x1, y1, z1] = box;
      const middle = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
      const piece = pieces.add({ kind: 'lid', at: middle, size: [x1 - x0, y1 - y0, z1 - z0], mass, building: b.id });
      asHouse(piece);
      return { piece: mark(piece), middle };
    },
  };
}
