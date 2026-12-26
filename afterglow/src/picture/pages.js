import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, Quaternion, Vector3,
} from 'three';
import { solidsOf } from '../sim/level.js';
import { colourOf } from './build.js';
import { hash } from './hash.js';

const MOST_HITS = 80;
const MOST_EACH = 6;
const SIZE = { wide: 0.12, long: 0.17 };
// Half a page's length and a little, or a resting page would reach into what stands there.
const CLEAR = 0.12;
const FLOOR = 0.006;
const LAG = 0.25;

// The sides of a stack are books too, but its box is of another kind.
export const shakesPages = (hit) => hit.kind === 'books' || hit.kind === 'trolley' || (hit.kind === 'stack' && Math.abs(hit.normal[0]) > 0.5);

const onFloor = (level, open) => solidsOf(level, open).filter((box) => box.kind !== 'barrier' && box.min[1] < 0.5);

const free = (level, solids, x, z) => {
  const { minX, maxX, minZ, maxZ } = level.floor;
  return x >= minX + CLEAR && x <= maxX - CLEAR && z >= minZ + CLEAR && z <= maxZ - CLEAR
    && solids.every(({ min, max }) => x < min[0] - CLEAR || x > max[0] + CLEAR || z < min[2] - CLEAR || z > max[2] + CLEAR);
};

function outOf(hit, solids) {
  const [nx, , nz] = hit.normal;
  if (Math.hypot(nx, nz) > 0.5) return [nx, nz];
  const [x, , z] = hit.at;
  const under = solids.find(({ min, max }) => x >= min[0] - 0.02 && x <= max[0] + 0.02 && z >= min[2] - 0.02 && z <= max[2] + 0.02);
  if (under && under.max[0] - under.min[0] < under.max[2] - under.min[2]) return [x > (under.min[0] + under.max[0]) / 2 ? 1 : -1, 0];
  return [0, under && z < (under.min[2] + under.max[2]) / 2 ? -1 : 1];
}

function rest(level, solids, start, out, side, reach) {
  for (let more = 0; more < 40; more++) {
    for (const aside of [0, 0.2, -0.2, 0.45, -0.45]) {
      const x = start[0] + out[0] * (reach + more * 0.08) + side[0] * aside;
      const z = start[2] + out[1] * (reach + more * 0.08) + side[1] * aside;
      if (free(level, solids, x, z)) return [x, z];
    }
  }
  return [level.start.x, level.start.z];
}

const fallen = (speed, t) => speed * (t - LAG * (1 - Math.exp(-t / LAG)));

// Worked out from the hit and the age alone, so that slow time and the replay show the same.
export function pagesOf(hit, level, open = false) {
  const solids = onFloor(level, open);
  const out = outOf(hit, solids);
  const side = [-out[1], out[0]];
  const count = 3 + Math.floor(hash(hit.n, 100) * 4);
  return Array.from({ length: count }, (_, i) => {
    const r = (k) => hash(hit.n * 8 + i, 200 + k);
    const start = [hit.at[0] + out[0] * 0.04 + side[0] * (r(0) - 0.5) * 0.08, hit.at[1] + (r(1) - 0.5) * 0.06, hit.at[2] + out[1] * 0.04 + side[1] * (r(0) - 0.5) * 0.08];
    const speed = 0.42 + r(2) * 0.34;
    const height = FLOOR + i * 0.0012;
    const drop = Math.max(0, start[1] - height);
    let [low, high] = [0, drop / speed + 2 * LAG + 0.1];
    for (let k = 0; k < 30; k++) {
      const middle = (low + high) / 2;
      if (fallen(speed, middle) < drop) low = middle;
      else high = middle;
    }
    const lands = high;
    const [x, z] = rest(level, solids, start, out, side, 0.16 + r(3) * 0.55);
    const end = [x + side[0] * (r(4) - 0.5) * 0.3, z + side[1] * (r(4) - 0.5) * 0.3];
    if (!free(level, solids, ...end)) end.splice(0, 2, x, z);
    const [wave, phase, spin] = [3.5 + r(5) * 2.5, r(6) * 6.283, (r(7) - 0.5) * 3];
    const euler = new Euler();

    return {
      lands,
      at(age, position, quaternion) {
        const t = Math.min(Math.max(age, 0), lands);
        const y = Math.max(height, start[1] - fallen(speed, t));
        const away = 1 - Math.exp(-t * 2.6 / Math.max(0.4, lands));
        const share = away / (1 - Math.exp(-2.6));
        const k = t >= lands ? 1 : Math.min(1, share);
        const air = Math.min(1, (y - height) / 0.3) * Math.min(1, t * 3);
        const sway = Math.sin(t * wave + phase) * 0.07 * air;
        position.set(start[0] + (end[0] - start[0]) * k + side[0] * sway, y, start[2] + (end[1] - start[2]) * k + side[1] * sway);
        const tilt = Math.sin(t * wave + phase + 1.3) * 0.8 * air;
        const roll = Math.cos(t * wave * 0.7 + phase) * 0.45 * air;
        quaternion.setFromEuler(euler.set(tilt, phase + spin * t, roll, 'YXZ'));
      },
    };
  });
}

function sheet() {
  const positions = [];
  const colours = [];
  const bend = (x) => 0.012 * ((2 * x) / SIZE.wide) ** 2;
  const quad = (x0, x1, z0, z1, lift, hex) => {
    const colour = colourOf(hex);
    for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) {
      positions.push(x, bend(x) + lift, z);
      colours.push(colour.r, colour.g, colour.b);
    }
  };
  for (let i = 0; i < 4; i++) {
    const [a, b] = [i, i + 1].map((k) => -SIZE.wide / 2 + (k * SIZE.wide) / 4);
    quad(a, b, -SIZE.long / 2, SIZE.long / 2, 0, '#fbf8ee');
    for (let line = 0; line < 8; line++) {
      const z = -SIZE.long / 2 + 0.022 + line * 0.018;
      quad(Math.max(a, -SIZE.wide / 2 + 0.016), Math.min(b, line === 7 ? 0.005 : SIZE.wide / 2 - 0.016), z, z + 0.004, 0.0004, '#b4bbc8');
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createPages(level, materials) {
  const mesh = new InstancedMesh(sheet(), materials.leaf, MOST_HITS * MOST_EACH);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.count = 0;
  mesh.name = 'pages';
  const made = new Map();
  let stamp = null;
  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const one = new Vector3(1, 1, 1);

  return {
    mesh,
    update({ fight, time }, history) {
      if (stamp !== history.stamp) {
        stamp = history.stamp;
        made.clear();
      }
      let count = 0;
      for (const hit of history.hits.filter(shakesPages).slice(-MOST_HITS)) {
        const age = time - hit.time;
        if (age < 0) continue;
        if (!made.has(hit.n)) made.set(hit.n, pagesOf(hit, level, fight.turnAt !== null && hit.time >= fight.turnAt));
        for (const page of made.get(hit.n)) {
          page.at(age, position, quaternion);
          mesh.setMatrixAt(count++, matrix.compose(position, quaternion, one));
        }
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
