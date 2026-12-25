import { Color, ConeGeometry, CylinderGeometry, Euler, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import { float, mix, mx_noise_float, normalWorld, positionGeometry, positionWorld, smoothstep, texture, vec3 } from 'three/tsl';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { inView } from '../fur/strands.js';
import { TREE_HEIGHT } from './layout.js';
import { randomFrom } from './noise.js';
import { offWay } from './path.js';
import { fromThreeSides } from './triplanar.js';

export const MOSS = vec3(0.045, 0.07, 0.012);
const BARK_METRES = 0.75;

// The file's tiling bark, and not the trunk's own atlas, whose edges are smeared streaks.
export function barkMaps(parts) {
  const found = parts.find((part) => /_bark$/.test(part.material.name));
  if (!found) throw new Error('fir_trunks.glb holds no material ending in _bark: check the material names in the file.');
  return { colors: found.material.map, normals: found.material.normalMap };
}

function mossOn(low, strength) {
  const patch = mx_noise_float(positionWorld.mul(vec3(6, 2.4, 6))).add(mx_noise_float(positionWorld.mul(21)).mul(0.6));
  const shaded = smoothstep(0.5, -0.6, normalWorld.xz.dot(sunWorld.xz));
  const up = smoothstep(-0.2, 0.5, normalWorld.y);
  return smoothstep(0.35, 0.75, patch.add(low.mul(shaded.mul(0.8).add(up).add(0.1))).mul(strength));
}

const mossColor = () => mix(vec3(0.022, 0.042, 0.008), vec3(0.085, 0.115, 0.018), mx_noise_float(positionWorld.mul(34)).add(0.5))
  .mul(mx_noise_float(positionWorld.mul(140)).mul(0.8).add(1));

function side(maps) {
  const tri = fromThreeSides(maps.colors, maps.normals, BARK_METRES, 1.6);
  const lichen = smoothstep(0.3, 0.65, mx_noise_float(positionWorld.mul(vec3(9, 5, 9))).add(mx_noise_float(positionWorld.mul(47)).mul(0.5)));
  const color = mix(tri.color.mul(vec3(1.2, 1.05, 0.92)), vec3(0.11, 0.125, 0.095).mul(mx_noise_float(positionWorld.mul(90)).add(1)), lichen.mul(0.3));
  return { color, normal: inView(tri.normal) };
}

// `plain` drops the scan's atlas: its forest floor and smeared edges show on the flare and up the stem.
export function scanMaterial(from, maps, { plain = false, mossy = 0.5 }) {
  const material = new MeshStandardNodeMaterial({ roughness: 1 });
  const low = smoothstep(2.4, 0.1, positionGeometry.y);
  let color;
  if (plain) {
    const flat = side(maps);
    color = flat.color;
    material.normalNode = flat.normal;
  } else {
    material.normalMap = from.normalMap;
    material.normalScale.set(2, 2);
    color = texture(from.map).rgb.mul(vec3(1.15, 1.05, 0.95));
  }
  material.colorNode = mix(color, mossColor(), mossOn(low, mossy).mul(mossy > 0.2 ? 1 : 0.3));
  material.aoNode = smoothstep(-0.1, 0.9, positionGeometry.y).mul(0.4).add(0.55);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  return material;
}

function stemMaterial(maps) {
  const material = new MeshStandardNodeMaterial({ roughness: 1 });
  const flat = side(maps);
  const low = smoothstep(0.11, 0.0, positionGeometry.y);
  material.normalNode = flat.normal;
  material.colorNode = mix(flat.color.mul(0.95), mossColor(), mossOn(low, 0.65));
  material.aoNode = smoothstep(0, 0.05, positionGeometry.y).mul(0.5).add(0.5);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  return material;
}

// One for all stems, as every further material costs its own compiling.
const shared = new WeakMap();
const stemsMaterial = (maps) => shared.get(maps) ?? shared.set(maps, stemMaterial(maps)).get(maps);

function stemGeometry(sides, rings) {
  const geometry = new CylinderGeometry(1, 1, 1, sides, rings, true).translate(0, 0.5, 0);
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i) ** 1.8;
    const turn = Math.atan2(at.getZ(i), at.getX(i));
    const lobes = 0.55 + 0.45 * Math.sin(turn * 4 + 1) * Math.sin(turn * 3 + 2);
    const wide = (1 - 0.72 * y) * (1 + 0.95 * Math.exp(-y / 0.028) * lobes) * (1 + 0.05 * Math.sin(turn * 2 + y * 40));
    at.setXYZ(i, at.getX(i) * wide + 0.45 * Math.sin(y * 7), y, at.getZ(i) * wide + 0.3 * Math.sin(y * 11 + 1));
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function leanOf(tree) {
  const lean = tree.lean ?? [0, 0];
  return new Quaternion().setFromEuler(new Euler(lean[0], tree.turn, lean[1], 'XZY'));
}

export function stems(list, maps, { sides = 11, rings = 16, seed = 47 } = {}) {
  const random = randomFrom(seed);
  const mesh = new InstancedMesh(stemGeometry(sides, rings), stemsMaterial(maps), list.length);
  const m = new Matrix4();
  const tone = new Color();
  list.forEach((tree, i) => {
    const tall = TREE_HEIGHT[tree.kind] * tree.size * 0.94;
    m.compose(new Vector3(tree.x, tree.y, tree.z), leanOf(tree), new Vector3(tree.radius, tall, tree.radius));
    mesh.setMatrixAt(i, m);
    const light = 0.6 + random() * 0.8;
    mesh.setColorAt(i, tone.setRGB(light * (0.9 + random() * 0.25), light, light * (0.85 + random() * 0.25)));
  });
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return mesh;
}

export function deadTwigs(list, maps, seed = 53) {
  const random = randomFrom(seed);
  const twigs = [];
  for (const tree of list) {
    if (offWay(tree.x, tree.z) > 28) continue;
    for (let i = 0; i < 12; i++) {
      const high = 0.7 + random() ** 1.3 * 6;
      if (high > TREE_HEIGHT[tree.kind] * tree.size * 0.6) continue;
      const turn = random() * Math.PI * 2;
      const long = 0.12 + random() ** 2 * 0.6;
      const way = new Vector3(Math.cos(turn), -0.45 + random() * 0.6, Math.sin(turn)).normalize();
      const thick = tree.radius * (1 - (0.7 * high) / (TREE_HEIGHT[tree.kind] * tree.size));
      const at = new Vector3(0, high, 0).applyQuaternion(leanOf(tree)).add(new Vector3(tree.x, tree.y, tree.z)).addScaledVector(way, thick * 0.8 + long / 2);
      twigs.push({ at, way, long, wide: 0.006 + random() * 0.012 });
    }
  }
  const material = new MeshStandardNodeMaterial({ roughness: 1 });
  material.colorNode = texture(maps.colors, positionWorld.xy.mul(2)).rgb.mul(1.4);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  const mesh = new InstancedMesh(new ConeGeometry(1, 1, 5, 1, true), material, twigs.length);
  const m = new Matrix4();
  const up = new Vector3(0, 1, 0);
  twigs.forEach((twig, i) => {
    m.compose(twig.at, new Quaternion().setFromUnitVectors(up, twig.way), new Vector3(twig.wide, twig.long, twig.wide));
    mesh.setMatrixAt(i, m);
  });
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return mesh;
}
