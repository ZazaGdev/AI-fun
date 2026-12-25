import { Color, DoubleSide, Euler, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import { float, luminance, mix, mx_noise_float, normalWorld, normalize, normalView, positionGeometry, positionLocal, positionWorld, smoothstep, texture, time, varying, vec3, vec4 } from 'three/tsl';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { fromThreeSides } from './triplanar.js';
import { inView } from '../fur/strands.js';
import { nearEye } from './clear.js';
import { LeafMaterial, pushed } from './foliage.js';
import { fromBed } from './ground-height.js';
import { KINDS } from './layout.js';
import { barkMaps } from './bark.js';
import { wetAt, wetLine } from './wet.js';
import { coneGeometry, loadModel, loadTexture, stood } from './models.js';
import { randomFrom } from './noise.js';

const CUT_OUT = ['fern_02', 'grass_medium_01', 'grass_medium_02', 'shrub_03'];
const MOSSY = { rock_moss_set_01: 0.5, rock_moss_set_02: 0.55, boulder_01: 0.65, tree_stump_01: 0.25, tree_stump_02: 0.25, dead_tree_trunk: 0.6, dead_tree_trunk_02: 0.55, root_cluster_01: 0.3, pine_roots: 0.3 };
// Because their scans stretch into long streaks down the sides.
const STREAKED = ['tree_stump_01', 'tree_stump_02', 'root_cluster_01', 'dead_tree_trunk', 'dead_tree_trunk_02'];
const TINT = { fern_02: [0.9, 1, 0.7], grass_medium_01: [1.05, 1.1, 0.65], grass_medium_02: [0.95, 1.05, 0.65], shrub_03: [0.8, 0.95, 0.7] };

function solid(old, model, bark) {
  const material = new MeshStandardNodeMaterial({ normalMap: old.normalMap, roughness: 1 });
  material.normalScale.set(1.3, 1.3);
  const scan = texture(old.map).rgb;
  const patch = mx_noise_float(positionWorld.mul(4.5)).add(mx_noise_float(positionWorld.mul(19)).mul(0.5));
  const grain = mx_noise_float(positionWorld.mul(110)).mul(0.55).add(mx_noise_float(positionWorld.mul(31)).mul(0.35)).add(1);
  const green = smoothstep(0.35, 0.75, normalWorld.y.mul(0.7).add(patch.mul(0.65))).mul(MOSSY[model] ?? 0).mul(1.6).min(1);
  const moss = mix(vec3(0.028, 0.052, 0.008), vec3(0.09, 0.12, 0.018), smoothstep(-0.4, 0.6, patch)).mul(grain);
  const pebble = /^(stone|rock_0)/.test(model);
  const bright = model === 'boulder_01' ? 0.6 : 0.8;
  let body = pebble ? mix(scan, vec3(luminance(scan)), 0.45).mul(0.55) : scan.mul(bright);
  if (STREAKED.includes(model)) {
    const flat = fromThreeSides(bark.colors, bark.normals, 0.6, 1.4);
    const steep = smoothstep(0.85, 0.35, normalWorld.y.abs());
    body = mix(body, flat.color.mul(vec3(1.5, 1.25, 1.05)), steep.mul(0.75));
  }
  const wet = wetAt();
  // Moss stays bright where the spray feeds it.
  // Under the water the moss is a dull weed and not the bright cushion of the spray.
  const drowned = smoothstep(wetLine.add(0.005), wetLine.sub(0.045), positionWorld.y).mul(wet);
  material.colorNode = mix(body.mul(float(1).sub(wet.mul(0.62))), moss.mul(wet.mul(0.35).add(1)).mul(float(1).sub(drowned.mul(0.8))), green);
  material.roughnessNode = mix(float(0.92), mix(float(0.45), float(0.85), green), wet);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  return material;
}

function soft(old, map, model) {
  const sample = texture(map);
  const color = sample.rgb.mul(vec3(...TINT[model]));
  const height = positionGeometry.y.mul(5).clamp(0, 1);
  const sway = time.mul(1.7).add(positionLocal.x.mul(5)).add(positionLocal.z.mul(3)).sin().mul(0.006).mul(height);
  const position = positionLocal.add(vec3(sway, 0, sway.mul(0.6))).add(pushed(positionLocal, height));
  const normal = normalize(mix(normalView, inView(vec3(0, 1, 0)), 0.45));
  const low = smoothstep(0, 0.16, positionGeometry.y).mul(0.55).add(0.45);
  const material = new LeafMaterial({ color: color.mul(low), normal, thin: float(1), open: low.mul(0.8) });
  material.side = DoubleSide;
  material.alphaTest = 0.4;
  material.positionNode = position;
  material.colorNode = vec4(color, sample.a.mul(1.15));
  material.receivedShadowPositionNode = varying(positionWorld.add(sunWorld.mul(0.05)));
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  return material;
}

const NOTHING = new Matrix4().makeScale(0, 0, 0);

function inTheWay(geometry, matrix) {
  geometry.computeBoundingSphere();
  const { center, radius } = geometry.boundingSphere;
  const e = matrix.elements;
  const size = Math.hypot(e[0], e[1], e[2]);
  const p = center.clone().applyMatrix4(matrix);
  if (!nearEye([p.x, p.y, p.z], radius * size)) return false;
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i += 3) {
    p.fromBufferAttribute(at, i).applyMatrix4(matrix);
    if (nearEye([p.x, p.y, p.z])) return true;
  }
  return false;
}

export async function createScatter(things) {
  const names = [...new Set(Object.values(KINDS).flatMap((k) => k.models.map((m) => m.split(':')[0])))].filter((n) => n !== 'cone');
  const [bark, models, maps] = await Promise.all([
    loadModel('fir_trunks').then(barkMaps),
    Promise.all(names.map(loadModel)),
    Promise.all(CUT_OUT.map((name) => loadTexture(`./textures/${name}.webp`))),
  ]);
  const materials = new Map();
  const parts = new Map();
  names.forEach((name, i) => {
    models[i].forEach((part, k) => {
      stood(part);
      const cut = CUT_OUT.indexOf(name);
      if (!materials.has(part.material)) materials.set(part.material, cut >= 0 ? soft(part.material, maps[cut], name) : solid(part.material, name, bark));
      parts.set(`${name}:${k}`, { geometry: part.geometry, material: materials.get(part.material) });
    });
  });
  const cone = new MeshStandardNodeMaterial({ roughness: 0.85 });
  cone.colorNode = mix(vec3(0.05, 0.022, 0.01), vec3(0.2, 0.1, 0.042), mx_noise_float(positionWorld.mul(160)).add(0.5));
  cone.mrtNode = ownSpeed(positionWorld, positionWorld);
  parts.set('cone:0', { geometry: coneGeometry(), material: cone });

  // Parted along the way, so that what lies behind the eyes is left out of the drawing.
  const groups = new Map();
  for (const thing of things) {
    const key = `${thing.model}|${Math.floor(-thing.z / 6)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(thing);
  }
  const random = randomFrom(83);
  const meshes = [];
  const m = new Matrix4();
  const turn = new Quaternion();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const tone = new Color();
  for (const [key, list] of groups) {
    const name = key.split('|')[0];
    const part = parts.get(name);
    if (!part) throw new Error(`The layout asks for ${name}, which its file does not hold: correct the models of KINDS in layout.js.`);
    const kind = KINDS[list[0].kind];
    const mesh = new InstancedMesh(part.geometry, part.material, list.length);
    list.forEach((thing, i) => {
      turn.setFromEuler(euler.set(0, thing.turn, thing.pitch));
      m.compose(new Vector3(thing.x, thing.y, thing.z), turn, new Vector3(thing.size, thing.size, thing.size));
      // Left out, because dry wood lies as black bars across the moss that the eye rests on.
      const onBed = ['branch', 'roots', 'bark', 'cone'].includes(thing.kind) && fromBed(thing.x, thing.z) < 1.4;
      // Nor broken bark before the mouth, because from this low it shines as pale rags on the earth.
      const onFloor = thing.kind === 'bark' && thing.z > -7;
      mesh.setMatrixAt(i, onBed || onFloor || inTheWay(part.geometry, m) ? NOTHING : m);
      const light = 0.7 + random() * 0.55;
      mesh.setColorAt(i, tone.setRGB(light * (0.9 + random() * 0.25), light, light * (0.85 + random() * 0.2)));
    });
    mesh.computeBoundingSphere();
    Object.assign(mesh, { castShadow: kind.tall > 0.1 && list[0].kind !== 'grass', receiveShadow: true });
    mesh.userData.kind = list[0].kind;
    meshes.push(mesh);
  }
  return meshes;
}
