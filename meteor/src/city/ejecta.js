import { BufferAttribute, BufferGeometry, Mesh, Quaternion, Vector3 } from 'three/webgpu';
import { rimAt, surfaceAt } from '../blast/crater.js';
import { paired } from '../blast/drawn-trails.js';
import { jetBundles } from '../blast/jets.js';
import { throwPieces, wallsOf } from '../blast/thrown.js';
import { CROSS, HIT, LANES, MAIN, SQUARE, STREET_HALF, groundHeight, onTerrace } from '../ground/height.js';
import { noise2, randomFrom } from '../ground/noise.js';
import { ASPHALT, CONCRETE, MUD, PAVING, ROCKS } from '../materials/library.js';
import { farHouses } from './far.js';

export const EJECTA = { slabs: 160, stones: 900, blocks: 26, from: 24, to: 90, rays: 300, most: 60000, clods: 3200, clodsFrom: 45, heavy: 310, heavyFrom: 60, heavyTo: 220 };
// Way from the hit and how many, after physics.md: two or three rays, the fewest toward the sea.
const RAYS = [[0.45, 18], [-1.3, 16], [2.1, 8]];
const SETTLED = 60;
const UP = new Vector3(0, 1, 0);

export const ejectaGround = (x, z) => surfaceAt(x, z, SETTLED);

function tiltOfGround(x, z) {
  const e = 0.6;
  return new Vector3(ejectaGround(x - e, z) - ejectaGround(x + e, z), 2 * e, ejectaGround(x, z - e) - ejectaGround(x, z + e)).normalize();
}

const phi = (1 + Math.sqrt(5)) / 2;
const ICO = {
  corners: [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]]
    .map((v) => new Vector3(...v).normalize()),
  faces: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]],
};

function finer({ corners, faces }) {
  const out = [...corners];
  const known = new Map();
  const middle = (a, b) => {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    if (!known.has(key)) known.set(key, out.push(out[a].clone().add(out[b]).normalize()) - 1);
    return known.get(key);
  };
  return {
    corners: out,
    faces: faces.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
    }),
  };
}

const FINE = finer(ICO);

function createBuffer() {
  const [position, normal, tone] = [[], [], []];
  const [ab, ac, n, middle] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  return {
    position, normal, tone,
    get corners() { return position.length / 3; },
    // Flat faces, because a smooth lump reads as a ball and a broken stone has edges.
    face(a, b, c, color, layer, from) {
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
      if (n.dot(middle.copy(a).add(b).add(c).divideScalar(3).sub(from)) < 0) n.negate();
      for (const v of [a, b, c]) {
        position.push(v.x, v.y, v.z);
        normal.push(n.x, n.y, n.z);
        // Mottled by place and not face by face, which drew every facet as its own flat patch like a cut jewel.
        const mottle = 1 + 0.34 * noise2(v.x * 3.1 + v.y * 2.3, v.z * 3.1 - v.y * 1.7) + 0.18 * noise2(v.x * 0.9, v.z * 0.9 + v.y);
        tone.push(color[0] * mottle, color[1] * mottle, color[2] * mottle, layer);
      }
    },
  };
}

// Moved as a whole until the share `sunk` of its height over the ground is under it, so that nothing floats on any slope.
function settle(points, sunk) {
  let [low, high] = [Infinity, -Infinity];
  for (const p of points) {
    const h = p.y - ejectaGround(p.x, p.z);
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  const by = -(low + sunk * (high - low));
  for (const p of points) p.y += by;
}

function middleOf(position, from, to) {
  const sum = [0, 0, 0];
  for (let k = from * 3; k < to * 3; k++) sum[k % 3] += position[k];
  return sum.map((v) => v / (to - from));
}

const shaded = (color, by) => color.map((v) => v * by);
const EARTH = [0.085, 0.058, 0.037];

function skirt(out, random, x, z, reach, high) {
  const top = [];
  const foot = [];
  const turn = random() * 6.28;
  for (let k = 0; k < 6; k++) {
    const a = turn + ((k + random() * 0.5) / 6) * Math.PI * 2;
    const far = reach * (0.8 + random() * 0.7);
    const [fx, fz] = [x + Math.cos(a) * far, z + Math.sin(a) * far];
    const [tx, tz] = [x + Math.cos(a) * reach * 0.42, z + Math.sin(a) * reach * 0.42];
    foot.push(new Vector3(fx, ejectaGround(fx, fz) - 0.03, fz));
    top.push(new Vector3(tx, ejectaGround(tx, tz) + high * (0.6 + random() * 0.8), tz));
  }
  const under = new Vector3(x, ejectaGround(x, z) - 4, z);
  const color = shaded(EARTH, 1.25 + random() * 0.55);
  for (let k = 0; k < 6; k++) {
    const next = (k + 1) % 6;
    out.face(foot[k], foot[next], top[k], color, MUD, under);
    out.face(top[k], foot[next], top[next], color, MUD, under);
  }
}

function lump(out, random, { x, z, size, fine, color, layer, sunk }) {
  const shape = fine ? FINE : ICO;
  const cuts = Array.from({ length: fine ? 4 : 3 }, () => ({ n: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), at: 0.4 + random() * 0.35 }));
  const turn = new Quaternion(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
  const squash = new Vector3(1, 0.55 + random() * 0.3, 0.65 + random() * 0.4).multiplyScalar(size / 2);
  const lean = new Quaternion().setFromUnitVectors(UP, tiltOfGround(x, z)).multiply(new Quaternion().setFromAxisAngle(UP, random() * 6.28));
  const centre = new Vector3(x, ejectaGround(x, z), z);
  const points = shape.corners.map((corner) => {
    const p = corner.clone().multiplyScalar(0.62 + random() * 0.72);
    for (const { n, at } of cuts) p.addScaledVector(n, -Math.max(0, p.dot(n) - at));
    return p.applyQuaternion(turn).multiply(squash).applyQuaternion(lean).add(centre);
  });
  settle(points, sunk);
  const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
  const own = shaded(color, 0.85 + random() * 0.3);
  for (const [a, b, c] of shape.faces) out.face(points[a], points[b], points[c], own, layer, middle);
}

const onOldStreet = (x, z) => Math.abs(z - MAIN.z) < MAIN.half || CROSS.some((c) => Math.abs(x - c) < STREET_HALF) || LANES.some((c) => Math.abs(z - c) < STREET_HALF);
const onSquareSide = (x, z) => Math.min(Math.abs(x - SQUARE.x0), Math.abs(x - SQUARE.x1), Math.abs(z - SQUARE.z0), Math.abs(z - SQUARE.z1)) < 3.5;

const SURFACES = {
  asphalt: { top: [0.07, 0.067, 0.064], layer: ASPHALT, broken: [0.15, 0.135, 0.11], edge: ROCKS },
  paving: { top: [0.25, 0.215, 0.165], layer: PAVING, broken: [0.34, 0.31, 0.25], edge: CONCRETE },
};
const MARKING = [0.55, 0.52, 0.44];
const BED = [0.2, 0.15, 0.095];

function slab(out, random, { x, z, long, wide, thick, surface, marked, lift, yaw, sunk }) {
  const count = 7 + Math.floor(random() * 4);
  const rim = Array.from({ length: count }, (_, k) => {
    const a = ((k + (random() - 0.5) * 0.75) / count) * Math.PI * 2;
    const far = 0.72 + random() * 0.42;
    return [Math.cos(a) * far * long / 2, Math.sin(a) * far * wide / 2];
  });
  const outward = Math.atan2(z - HIT.z, x - HIT.x);
  const tangent = new Vector3(-Math.sin(outward), 0, Math.cos(outward));
  // The inner side must rise, because the pavement at a real rim is folded back outward from the hole.
  const fold = new Quaternion().setFromAxisAngle(tangent, -lift);
  const lean = new Quaternion().setFromUnitVectors(UP, tiltOfGround(x, z));
  const turn = lean.multiply(fold).multiply(new Quaternion().setFromAxisAngle(UP, yaw))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (random() - 0.5) * 0.45));
  const centre = new Vector3(x, ejectaGround(x, z), z);
  const local = (px, py, pz) => new Vector3(px, py, pz).applyQuaternion(turn).add(centre);
  const ring = (k, high, jitter) => rim.map(([px, pz]) => local(px * k * (0.9 + random() * 0.2), high + (random() - 0.5) * jitter, pz * k * (0.9 + random() * 0.2)));
  const top = ring(1, thick / 2, thick * 0.35);
  const inner = ring(0.55, thick / 2, thick * 0.22);
  const under = ring(0.9, -thick * 0.7, thick * 0.4);
  const bed = ring(0.5, -thick * 0.95, thick * 0.9);
  const crown = local(0, thick / 2, 0);
  const sole = local(0, -thick * 0.8, 0);
  const paint = [];
  if (marked) {
    const across = (random() - 0.5) * wide * 0.3;
    const [from, to] = [-long * (0.2 + random() * 0.12), long * (0.15 + random() * 0.15)];
    paint.push(...[[from, -0.075], [to, -0.07], [to - random() * 0.12, 0.07], [from + random() * 0.1, 0.075]].map(([px, dz]) => local(px, thick / 2 + thick * 0.2 + 0.008, across + dz)));
  }
  settle([...top, ...inner, ...under, ...bed, crown, sole, ...paint], sunk);
  const middle = [...top, ...under].reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(count * 2);
  const look = SURFACES[surface];
  const color = shaded(look.top, 0.82 + random() * 0.34);
  const gravel = shaded(BED, 0.8 + random() * 0.45);
  for (let k = 0; k < count; k++) {
    const next = (k + 1) % count;
    out.face(crown, inner[k], inner[next], color, look.layer, middle);
    out.face(inner[k], top[k], top[next], color, look.layer, middle);
    out.face(inner[k], top[next], inner[next], color, look.layer, middle);
    out.face(sole, bed[next], bed[k], gravel, MUD, middle);
    out.face(bed[k], under[next], under[k], gravel, ROCKS, middle);
    out.face(bed[k], bed[next], under[next], gravel, MUD, middle);
    const side = shaded(look.broken, 0.75 + random() * 0.45);
    out.face(top[k], under[k], top[next], side, look.edge, middle);
    out.face(top[next], under[k], under[next], side, look.edge, middle);
  }
  if (paint.length) {
    out.face(paint[0], paint[1], paint[2], MARKING, CONCRETE, middle);
    out.face(paint[0], paint[2], paint[3], MARKING, CONCRETE, middle);
  }
}

function groundRules(buildings, far) {
  const free = (x, z, room) => !buildings.some((b) => x > b.x0 - room && x < b.x1 + room && z > b.z0 - room && z < b.z1 + room);
  const dry = (x, z, room) => free(x, z, room) && !onTerrace(x, z, room) && groundHeight(x, z) > 0.25
    && !far.some((h) => Math.abs(x - h.x) < h.w / 2 + room && Math.abs(z - h.z) < h.d / 2 + room);
  return { free, dry };
}

export function ejectaGeometry(buildings, seed = 57) {
  const random = randomFrom(seed);
  const out = createBuffer();
  const pieces = [];
  const far = farHouses();
  const { free, dry } = groundRules(buildings, far);
  const at = (angle, r) => [HIT.x + Math.cos(angle) * r, HIT.z + Math.sin(angle) * r];
  const record = (kind, x, z, size, make) => {
    const from = out.corners;
    make();
    const piece = { kind, x, z, size, from, to: out.corners, skirt: out.corners, centre: middleOf(out.position, from, out.corners) };
    pieces.push(piece);
    return piece;
  };
  const earthUp = (piece, make) => {
    make();
    piece.skirt = out.corners;
  };

  for (let laid = 0; laid < EJECTA.slabs;) {
    const angle = random() * Math.PI * 2;
    const inRim = random() < 0.5;
    const r = rimAt(angle) + (inRim ? random() * 4.5 - 1.5 : 3 + random() ** 1.5 * 14);
    const [cx, cz] = at(angle, r);
    const often = 1 + (onOldStreet(cx, cz) ? 5 : 0) + (onSquareSide(cx, cz) ? 2.5 : 0);
    if (random() * 8.5 > often) continue;
    for (let k = 3 + Math.floor(random() * 6); k > 0 && laid < EJECTA.slabs; k--) {
      const [x, z] = [cx + (random() - 0.5) * 6, cz + (random() - 0.5) * 6];
      const long = 1 + random() ** 2 * 3;
      const wide = long * (0.55 + random() * 0.35);
      const away = Math.hypot(x - HIT.x, z - HIT.z) - rimAt(Math.atan2(z - HIT.z, x - HIT.x));
      if (away < -2.5 || !free(x, z, long * 0.65)) continue;
      const stuck = away < 3;
      const surface = onOldStreet(x, z) || random() < 0.2 ? 'asphalt' : 'paving';
      const lift = stuck ? (0.3 + random() * 0.95) * (random() < 0.82 ? 1 : -0.6) : (random() - 0.5) * 0.7;
      const yaw = Math.atan2(HIT.z - z, x - HIT.x) + (random() - 0.5) * 1.8;
      const piece = record('slab', x, z, long, () => slab(out, random, {
        x, z, long, wide, thick: 0.12 + random() * 0.18, surface, lift, yaw,
        marked: surface === 'asphalt' && random() < 0.55, sunk: stuck ? 0.25 + random() * 0.22 : 0.12 + random() * 0.2,
      }));
      Object.assign(piece, { stuck, lift: stuck ? lift : 0 });
      if (stuck) earthUp(piece, () => skirt(out, random, x, z, wide * 0.55, 0.14));
      laid++;
    }
  }

  for (let laid = 0; laid < EJECTA.stones;) {
    const angle = random() * Math.PI * 2;
    const r = rimAt(angle) - 4 - Math.log(1 - random()) * 13;
    const ray = 0.55 + 0.45 * Math.sin(angle * 7 + Math.sin(angle * 3) * 2);
    if (r < EJECTA.from || r > EJECTA.to || (r > 38 && random() > ray)) continue;
    const [x, z] = at(angle, r);
    const size = Math.max(0.15, Math.min(1.6, 0.16 * (1 - random()) ** -0.65) * (1 - 0.4 * Math.min(1, Math.max(0, (r - 40) / 50))));
    if (!free(x, z, size * 0.8)) continue;
    const clod = random() < 0.6;
    const piece = record('stone', x, z, size, () => lump(out, random, {
      x, z, size, fine: size > 0.42, sunk: 0.22 + random() * 0.2,
      color: clod ? shaded(EARTH, 1 + random() * 0.7) : [[0.16, 0.128, 0.094], [0.22, 0.185, 0.14], [0.12, 0.096, 0.072]][Math.floor(random() * 3)],
      layer: clod ? MUD : ROCKS,
    }));
    if (size > 0.28) earthUp(piece, () => skirt(out, random, x, z, size * 0.72, size * 0.09));
    laid++;
  }

  for (let laid = 0; laid < EJECTA.blocks;) {
    const angle = random() * Math.PI * 2;
    const [x, z] = at(angle, Math.sqrt(random()) * rimAt(angle) * 0.82);
    // Rejected on steep ground, because a block on the bare wall would look glued to it.
    if (tiltOfGround(x, z).y < 0.82) continue;
    const size = 0.7 + random() ** 2 * 1.9;
    const stone = random() < 0.6;
    const piece = record('block', x, z, size, () => lump(out, random, {
      x, z, size, fine: true, sunk: 0.25 + random() * 0.2, color: stone ? [0.13, 0.11, 0.088] : [0.2, 0.175, 0.14], layer: stone ? ROCKS : CONCRETE,
    }));
    earthUp(piece, () => skirt(out, random, x, z, size * 0.7, size * 0.08));
    laid++;
  }

  for (const [way, many] of RAYS) {
    for (let laid = 0, tries = 0; laid < many && tries < 4000; tries++) {
      const r = EJECTA.to + random() ** 1.2 * (EJECTA.rays - EJECTA.to);
      const [cx, cz] = at(way + (random() - 0.5) * 0.06, r);
      const [x, z] = [cx + (random() - 0.5) * 9, cz + (random() - 0.5) * 9];
      const size = (0.8 + random() ** 1.5 * 1.4) * (1 - 0.35 * (r - EJECTA.to) / (EJECTA.rays - EJECTA.to));
      if (Math.hypot(x - HIT.x, z - HIT.z) > EJECTA.rays || !dry(x, z, size * 0.8)) continue;
      const clod = random() < 0.4;
      const piece = record('ray', x, z, size, () => lump(out, random, {
        x, z, size, fine: true, sunk: 0.25 + random() * 0.2,
        color: clod ? shaded(EARTH, 1 + random() * 0.6) : [0.15, 0.122, 0.092], layer: clod ? MUD : ROCKS,
      }));
      earthUp(piece, () => skirt(out, random, x, z, size * 0.75, size * 0.1));
      laid++;
    }
  }

  return flyingGeometry(out, pieces, throwPieces(pieces, wallsOf(buildings, far)));
}

const OCTAHEDRON = {
  corners: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
  faces: [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]],
};

// Farther out than the cloud reaches, which hides what comes down near the hit, or hardly any earth is seen to rain.
function heavyLumps(dry, walls, seed) {
  const random = randomFrom(seed);
  const bundles = jetBundles();
  const made = [];
  for (let tries = 0; made.length < EJECTA.heavy && tries < EJECTA.heavy * 30; tries++) {
    const angle = bundles[Math.floor(random() * bundles.length)] + (random() - 0.5) * 0.3;
    const r = EJECTA.heavyFrom + random() ** 1.3 * (EJECTA.heavyTo - EJECTA.heavyFrom);
    const [x, z] = [HIT.x + Math.cos(angle) * r, HIT.z + Math.sin(angle) * r];
    if (x < HIT.x && random() < 0.75) continue;
    const size = 0.45 + random() ** 1.6 * 0.65;
    if (!dry(x, z, size * 0.8)) continue;
    const shape = createBuffer();
    const clod = random() < 0.5;
    lump(shape, random, {
      x, z, size, fine: false, sunk: 0.3 + random() * 0.2,
      color: clod ? shaded(EARTH, 1 + random() * 0.6) : [0.15, 0.122, 0.092], layer: clod ? MUD : ROCKS,
    });
    made.push({ kind: 'heavy', x, z, size, shape, centre: middleOf(shape.position, 0, shape.corners) });
  }
  const flights = throwPieces(made, walls, seed + 1);
  // Left out, because it would have to pass through a house that stands behind it.
  return made.map((piece, i) => ({ piece, flight: flights[i] })).filter(({ flight }) => !flight.blocked);
}

// Ends under the ground it falls on, because thousands more to lie about would cost and hardly show. A mesh of its own,
// because the triangle limit of the pieces at rest is for what stays.
export function clodGeometry(buildings, seed = 19) {
  const random = randomFrom(seed);
  const out = createBuffer();
  const places = [];
  const far = farHouses();
  const bundles = jetBundles();
  for (let tries = 0; places.length < EJECTA.clods && tries < EJECTA.clods * 8; tries++) {
    const bundled = random() < 0.6;
    const angle = bundled ? bundles[Math.floor(random() * bundles.length)] + (random() - 0.5) * 0.4 : random() * Math.PI * 2;
    const r = EJECTA.clodsFrom - Math.log(1 - random() * 0.95) * 75;
    const [x, z] = [HIT.x + Math.cos(angle) * r, HIT.z + Math.sin(angle) * r];
    if (x < HIT.x && r > EJECTA.to && random() < 0.6) continue;
    const size = 0.25 + random() ** 2 * 0.3;
    if (buildings.some((b) => x > b.x0 - size && x < b.x1 + size && z > b.z0 - size && z < b.z1 + size)
      || far.some((h) => Math.abs(x - h.x) < h.w / 2 + size && Math.abs(z - h.z) < h.d / 2 + size)) continue;
    places.push({ kind: 'clod', x, z, size, centre: [x, ejectaGround(x, z) - size * 0.6, z] });
  }
  const walls = wallsOf(buildings, far);
  const thrown = throwPieces(places, walls, seed + 1);
  const pieces = [];
  const flights = [];
  places.forEach((place, i) => {
    // Left out, because it would have to pass through a house that stands behind it.
    if (thrown[i].blocked) return;
    const { centre, size } = place;
    const middle = new Vector3(...centre);
    const from = out.corners;
    const color = shaded(EARTH, 0.9 + random() * 0.8);
    const points = OCTAHEDRON.corners.map((c) => new Vector3(...c).multiplyScalar(size * (0.3 + random() * 0.45)).add(middle));
    for (const [a, b, c] of OCTAHEDRON.faces) out.face(points[a], points[b], points[c], color, MUD, middle);
    pieces.push({ ...place, from, to: out.corners, skirt: out.corners });
    flights.push(thrown[i]);
  });
  const heavy = { pieces: [], flights: [] };
  for (const { piece: { shape, ...piece }, flight } of heavyLumps(groundRules(buildings, far).dry, walls, seed + 2)) {
    const from = out.corners;
    for (const name of ['position', 'normal', 'tone']) for (const v of shape[name]) out[name].push(v);
    heavy.pieces.push({ ...piece, from, to: out.corners, skirt: out.corners });
    heavy.flights.push(flight);
  }
  const geometry = flyingGeometry(out, [...pieces, ...heavy.pieces], [...flights, ...heavy.flights]);
  // Apart, because they stay where they land and the clods do not.
  Object.assign(geometry.userData, { pieces, flights, heavy });
  return geometry;
}

function flyingGeometry(out, pieces, flights) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(out.position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(out.normal), 3));
  geometry.setAttribute('tone', new BufferAttribute(new Float32Array(out.tone), 4));
  for (const [name, data] of Object.entries(flightData(pieces, flights, out.corners))) geometry.setAttribute(name, new BufferAttribute(data, 4));
  Object.assign(geometry.userData, { pieces, flights });
  return geometry;
}

function flightData(pieces, flights, corners) {
  const [flyFrom, flySpeed, flySpin] = [0, 1, 2].map(() => new Float32Array(corners * 4));
  const put = (from, to, a, b, c) => {
    for (let k = from; k < to; k++) {
      flyFrom.set(a, k * 4);
      flySpeed.set(b, k * 4);
      flySpin.set(c, k * 4);
    }
  };
  pieces.forEach(({ from, to, skirt: end }, i) => {
    const flight = flights[i];
    if (flight.mode === 'rim') {
      put(from, to, [...flight.centre, flight.high], [0, 0, 0, 0], [...flight.spin, -1]);
      put(to, end, [...flight.centre, flight.high], [0, 0, 0, 0], [0, 0, 0, -1]);
      return;
    }
    put(from, to, [...flight.from, flight.start], [...flight.speed, flight.drag], [...flight.spin, flight.lands]);
    put(to, end, [0, 0, 0, flight.lands], [0, 0, 0, 0], [0, 0, 0, 0]);
  });
  return { flyFrom, flySpeed, flySpin };
}

export const thrownOf = (mesh) => paired(mesh.geometry.userData, mesh.children[0].geometry.userData.heavy);

export function createEjecta(buildings, material) {
  const mesh = new Mesh(ejectaGeometry(buildings), material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  // Without shadows of their own, which nobody would see under anything this small.
  mesh.add(Object.assign(new Mesh(clodGeometry(buildings), material), { receiveShadow: true, frustumCulled: false }));
  return mesh;
}
