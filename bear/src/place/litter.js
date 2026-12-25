import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Euler, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import { float, mx_noise_float, positionWorld, vec3 } from 'three/tsl';
import { ownSpeed } from '../picture/frame.js';
import { cavityAt } from './cave.js';
import { fromBed, groundHeight, riverAt, trailAt, underWater } from './ground-height.js';
import { noise2, randomFrom } from './noise.js';
import { LENGTH, offWay, placeBeside } from './path.js';

const PIECE = 4;

function pebble(random) {
  const geometry = new IcosahedronGeometry(1, 1);
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const lump = 1 + 0.3 * Math.sin(x * 7 + y * 4) * Math.sin(z * 6 - y * 5) + (random() - 0.5) * 0.02;
    at.setXYZ(i, x * lump, y * lump * 0.6, z * lump * 0.8);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function blade(wide, curl) {
  const points = [];
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const rows = [i, i + 1].map((k) => {
      const t = k / steps;
      const half = Math.sin(Math.PI * t) * wide * (1 + 0.2 * Math.sin(t * 17));
      const lift = curl * (t - 0.5) ** 2;
      return [[t - 0.5, lift + half * curl, -half], [t - 0.5, lift, 0], [t - 0.5, lift + half * curl, half]];
    });
    for (const j of [0, 1]) points.push(rows[0][j], rows[0][j + 1], rows[1][j], rows[1][j], rows[0][j + 1], rows[1][j + 1]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function twig() {
  const geometry = new CylinderGeometry(0.6, 1, 1, 5, 4, false).rotateZ(Math.PI / 2);
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) + 2.4 * Math.sin(at.getX(i) * 4.5));
  return geometry;
}

const KINDS = [
  { name: 'pebble', count: 6000, size: [0.003, 0.012], colors: [[0.07, 0.052, 0.036], [0.036, 0.028, 0.02], [0.13, 0.1, 0.068]], lift: -0.05 },
  { name: 'scale', count: 4500, size: [0.008, 0.017], colors: [[0.1, 0.045, 0.018], [0.055, 0.028, 0.014], [0.16, 0.08, 0.03]], lift: 0.004 },
  { name: 'twig', count: 3000, size: [0.04, 0.17], colors: [[0.065, 0.045, 0.03], [0.14, 0.115, 0.09], [0.035, 0.022, 0.014]], lift: 0.004 },
  { name: 'leaf', count: 900, size: [0.022, 0.05], colors: [[0.2, 0.11, 0.025], [0.1, 0.05, 0.015], [0.24, 0.17, 0.05]], lift: 0.008 },
];

function blownIn(kind, seed = 95) {
  const random = randomFrom(seed + kind.name.length);
  const count = { leaf: 1100, twig: 260, pebble: 900 }[kind.name] ?? 0;
  const out = [];
  for (let tries = 0; tries < count * 8 && out.length < count; tries++) {
    const x = (random() * 2 - 1) * 2.8;
    const z = -5.6 + random() * 8.4;
    const wall = cavityAt([x, 0.1, z]);
    if (wall > 0.1 || (wall < -0.55 && random() > 0.1) || Math.hypot(x, z + 0.35) < 0.45) continue;
    const size = kind.size[0] * 1.2 + random() ** 1.5 * (kind.size[1] - kind.size[0]);
    const color = kind.name === 'leaf' ? [[0.11, 0.05, 0.018], [0.065, 0.032, 0.014], [0.16, 0.09, 0.03]][Math.floor(random() * 3)] : kind.colors[Math.floor(random() * 3)];
    out.push({ x, y: groundHeight(x, z) + (kind.name === 'pebble' ? 0 : 0.008 + random() * 0.02), z, size, turn: random() * Math.PI * 2, tilt: [(random() - 0.5) * 0.7, (random() - 0.5) * 0.7], color, light: 0.65 + random() * 0.7 });
  }
  return out;
}

export function createLitter(seed = 91) {
  const random = randomFrom(seed);
  const shapes = { pebble: pebble(random), scale: blade(0.36, 0.7), twig: twig(), leaf: blade(0.3, 0.45) };
  const material = new MeshStandardNodeMaterial({ roughness: 0.9, side: DoubleSide });
  material.colorNode = vec3(0.75).mul(mx_noise_float(positionWorld.mul(260)).mul(0.5).add(1));
  material.aoNode = float(0.75);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  const meshes = [];
  const m = new Matrix4();
  const turn = new Quaternion();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const tone = new Color();
  for (const kind of KINDS) {
    const pieces = new Map();
    for (let tries = 0, made = 0; tries < kind.count * 3 && made < kind.count; tries++) {
      const side = (random() < 0.5 ? -1 : 1) * (random() < 0.55 ? 0.44 + (random() + random() - 1) * 0.24 : random() * 2.4);
      const at = placeBeside(random() * (LENGTH + 1), side);
      if (riverAt(at.x, at.z) > 0.2 || random() > 0.55 + noise2(at.x * 3, at.z * 3, 93) - (offWay(at.x, at.z) < 0.25 ? 0.35 : 0)) continue;
      made++;
      const key = Math.floor(-at.z / PIECE);
      if (!pieces.has(key)) pieces.set(key, []);
      const size = kind.size[0] + random() ** 2 * (kind.size[1] - kind.size[0]);
      const y = groundHeight(at.x, at.z) + (kind.name === 'pebble' ? size * kind.lift : kind.lift + random() * 0.006) - (trailAt(at.x, at.z) > 0.5 ? 0.002 : 0);
      pieces.get(key).push({ x: at.x, y, z: at.z, size, turn: random() * Math.PI * 2, tilt: [(random() - 0.5) * 0.3, (random() - 0.5) * 0.3], color: kind.colors[Math.floor(random() * 3)], light: 0.65 + random() * 0.7 });
    }
    for (const one of blownIn(kind)) {
      const key = Math.floor(-one.z / PIECE);
      if (!pieces.has(key)) pieces.set(key, []);
      pieces.get(key).push(one);
    }
    // Left out only after all are drawn from the dice, so that the litter of the way stays where it was.
    const crosses = (one) => ['twig', 'leaf'].includes(kind.name) && fromBed(one.x, one.z) < 1.2;
    for (const list of [...pieces.values()].map((all) => all.filter((one) => !crosses(one) && !underWater(one.x, one.z))).filter((some) => some.length)) {
      const mesh = new InstancedMesh(shapes[kind.name], material, list.length);
      list.forEach((one, i) => {
        turn.setFromEuler(euler.set(one.tilt[0], one.turn, one.tilt[1]));
        const thick = kind.name === 'twig' ? 0.012 + 0.012 * one.light : null;
        const scale = thick ? new Vector3(one.size, one.size * thick, one.size * thick) : new Vector3(one.size, one.size, one.size);
        m.compose(new Vector3(one.x, one.y, one.z), turn, scale);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, tone.setRGB(...one.color.map((c) => c * one.light)));
      });
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      mesh.userData.kind = 'litter';
      meshes.push(mesh);
    }
  }
  return meshes;
}
