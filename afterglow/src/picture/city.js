import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from 'three';
import { createRandom } from '../sim/random.js';
import { colourOf, createKit } from './build.js';
import { PALETTE } from './colours.js';

const STREET = -10;
const WALLS = ['#e6e5e1', '#dde2e6', '#d3d9df', '#eceae4', '#cfd6d8', '#e2ddd6'];
const ROOFS = ['#aab3bc', '#c4c9cc', '#97a3ae', '#b9b4ab'];
const GLASS = ['#8ea3b8', '#9fb4c6', '#7f95ab', '#b8c9d6'];

function windows(panes, random, box, towards) {
  const { x0, x1, z0, z1, top } = box;
  const tone = colourOf(GLASS[Math.floor(random() * GLASS.length)]);
  const floor = 2.9 + random() * 0.5;
  const bay = 1.7 + random() * 1.2;
  const wide = bay * (0.38 + random() * 0.24);
  const ribbon = random() < 0.28;
  // Only the two walls that look at the station, for the others are never seen.
  const faces = [
    towards.z > 0 ? { along: [x0, x1], at: (u, y) => [u, y, z1 + 0.03] } : { along: [x0, x1], at: (u, y) => [u, y, z0 - 0.03] },
    towards.x > 0 ? { along: [z0, z1], at: (u, y) => [x1 + 0.03, y, u] } : { along: [z0, z1], at: (u, y) => [x0 - 0.03, y, u] },
  ];
  const quad = (face, u0, u1, y0, y1) => {
    for (const [u, y] of [[u0, y0], [u1, y0], [u1, y1], [u0, y0], [u1, y1], [u0, y1]]) {
      panes.positions.push(...face.at(u, y));
      panes.colours.push(tone.r, tone.g, tone.b);
    }
  };
  for (const face of faces) {
    const [a, b] = face.along;
    const count = Math.floor((b - a - 0.8) / bay);
    if (count < 1) continue;
    const start = (a + b - count * bay) / 2;
    for (let y = top - floor; y > Math.max(STREET + 2, top - floor * 6); y -= floor) {
      if (ribbon) quad(face, a + 0.4, b - 0.4, y + 0.7, y + 1.9);
      else for (let i = 0; i < count; i++) quad(face, start + i * bay + (bay - wide) / 2, start + i * bay + (bay + wide) / 2, y + 0.6, y + 2.1);
    }
  }
}

function building(kit, panes, random, x, z, wide, deep, top, detail, bare) {
  const [x0, x1, z0, z1] = [x - wide / 2, x + wide / 2, z - deep / 2, z + deep / 2];
  const wall = WALLS[Math.floor(random() * WALLS.length)];
  const roof = ROOFS[Math.floor(random() * ROOFS.length)];
  kit.box('city', x0, x1, STREET, top, z0, z1, wall, detail ? 0.08 : 0);
  kit.box('city', x0 + 0.35, x1 - 0.35, top, top + 0.06, z0 + 0.35, z1 - 0.35, roof, 0);
  if (detail && !bare) {
    for (const [a, b, c, d] of [[x0, x1, z0, z0 + 0.3], [x0, x1, z1 - 0.3, z1], [x0, x0 + 0.3, z0, z1], [x1 - 0.3, x1, z0, z1]]) kit.box('city', a, b, top, top + 0.55, c, d, wall, 0.05);
  }
  const spot = (margin) => [x0 + margin + random() * Math.max(0.1, wide - margin * 2), z0 + margin + random() * Math.max(0.1, deep - margin * 2)];
  const extras = detail ? 2 + Math.floor(random() * 3) : Math.floor(random() * 2);
  for (let i = 0; i < (bare ? 0 : extras); i++) {
    const kind = random();
    const [u, v] = spot(1.4);
    if (kind < 0.3) {
      const r = 0.7 + random() * 0.5;
      for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) kit.box('city', u + dx * 0.6 - 0.07, u + dx * 0.6 + 0.07, top, top + 1.1, v + dz * 0.6 - 0.07, v + dz * 0.6 + 0.07, PALETTE.grey, 0);
      kit.turned('city', u, v, [[0, top + 1.1], [r, top + 1.1], [r, top + 2.5], [0, top + 3.1]], '#b4bcc4', 10);
    } else if (kind < 0.65) {
      kit.box('city', u - 0.35, u + 0.35, top, top + 1.2 + random(), v - 0.35, v + 0.35, wall, 0);
      kit.box('city', u - 0.45, u + 0.45, top + 1.9, top + 2.1, v - 0.45, v + 0.45, roof, 0);
    } else if (kind < 0.85) kit.box('city', u - 1.1, u + 1.1, top, top + 0.7 + random() * 0.7, v - 0.8, v + 0.8, roof, 0);
    else kit.rod('city', [u, top, v], [u, top + 2 + random() * 3, v], 0.035, PALETTE.grey, 4);
  }
  if (detail || random() < 0.7) windows(panes, random, { x0, x1, z0, z1, top }, { x: -Math.sign(x) || 1, z: -Math.sign(z) || 1 });
}

// `keep` gives a building's height in a place that may not show all of it, or null where none is to stand.
export function createCity(keep = null) {
  const random = createRandom(4117);
  const kit = createKit();
  const panes = { positions: [], colours: [] };
  const rings = [
    { from: 0, to: 45, cell: 12, detail: true, low: -5, high: 3 },
    { from: 45, to: 100, cell: 17, detail: false, low: -4, high: 9 },
    { from: 100, to: 215, cell: 27, detail: false, low: -2, high: 20 },
  ];
  for (const ring of rings) {
    for (let x = -225; x <= 225; x += ring.cell) {
      for (let z = -225; z <= 225; z += ring.cell) {
        const far = Math.hypot(Math.max(0, Math.abs(x) - 18), Math.max(0, Math.abs(z) - 10));
        if (far < ring.from || far >= ring.to) continue;
        const wide = ring.cell * (0.55 + random() * 0.3);
        const deep = ring.cell * (0.55 + random() * 0.3);
        const px = x + (random() - 0.5) * (ring.cell - wide);
        const pz = z + (random() - 0.5) * (ring.cell - deep);
        const tall = random() < 0.08 ? 8 + random() * 14 : 0;
        const top = ring.low + random() * (ring.high - ring.low) + (far > 14 ? tall : 0);
        // The track goes on into the city, and the street round the station stays open.
        if (pz + deep / 2 > -10.5 && pz - deep / 2 < -1) continue;
        if (Math.abs(px) - wide / 2 < 19 && pz + deep / 2 > -13 && pz - deep / 2 < 13) continue;
        const high = far < 14 ? Math.min(top, 0.2) : top;
        const kept = keep ? keep(px, pz, wide, deep, high) : high;
        if (kept !== null) building(kit, panes, random, px, pz, wide, deep, kept, ring.detail, keep !== null);
      }
    }
  }
  kit.box('city', -250, 250, STREET - 1, STREET, -250, 250, '#c3c6c8', 0);
  for (const z of [-14, 14]) kit.box('city', -200, 200, STREET, STREET + 0.05, z - 3, z + 3, '#8d939b', 0);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(panes.positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(panes.colours), 3));
  geometry.computeVertexNormals();
  const material = new MeshLambertMaterial({ vertexColors: true });
  const blocks = new Mesh(kit.geometry('city'), material);
  const glass = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, side: 2, emissive: '#22303f' }));
  blocks.name = 'city';
  glass.name = 'windows';
  for (const mesh of [blocks, glass]) mesh.matrixAutoUpdate = false;
  return [blocks, glass];
}
