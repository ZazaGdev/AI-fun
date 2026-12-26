import { BufferAttribute, BufferGeometry, CatmullRomCurve3, InstancedMesh, Matrix4, Mesh, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, NoColorSpace, Quaternion, RepeatWrapping, SphereGeometry, TubeGeometry, Vector3 } from 'three/webgpu';
import { attribute, float, luminance, mix, mx_noise_float, normalWorldGeometry, normalize, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inView } from '../fur/strands.js';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { nearEye } from './clear.js';
import { rockAt } from './cave.js';
// Inline for the sandboxed frame, see grow.js.
import CaveWorker from './cave-worker.js?worker&inline';
import { insideLight } from './inside-light.js';
import { loadModel, loadTexture, stood } from './models.js';
import { randomFrom } from './noise.js';
import { fromThreeSides } from './triplanar.js';

export const growCave = () => new Promise((done, failed) => {
  const worker = new CaveWorker();
  worker.onmessage = ({ data }) => {
    worker.terminate();
    done(data);
  };
  worker.onerror = (event) => {
    worker.terminate();
    failed(new Error(`The cave could not be made (${event.message}): open the console and fix the first error in src/place/cave.js.`));
  };
  worker.postMessage(null);
});

async function loadSet(name) {
  const [colors, normals] = await Promise.all([
    loadTexture(`./textures/${name}_diff.webp`),
    loadTexture(`./textures/${name}_nor.webp`, NoColorSpace),
  ]);
  for (const map of [colors, normals]) Object.assign(map, { wrapS: RepeatWrapping, wrapT: RepeatWrapping });
  return { colors, normals };
}

function rockMaterial(face, lichen) {
  const p = positionWorld;
  const n = normalWorldGeometry;
  const a = fromThreeSides(face.colors, face.normals, 1.45, 1.7);
  const fine = fromThreeSides(face.colors, face.normals, 0.37, 1);
  const b = fromThreeSides(lichen.colors, lichen.normals, 1.8, 1.5);
  const inside = insideLight(p, n).inside;
  const open = attribute('open', 'float');
  const crack = attribute('crack', 'float');

  const patch = mx_noise_float(p.mul(1.3)).add(mx_noise_float(p.mul(4.1)).mul(0.5));
  const grain = mx_noise_float(p.mul(23)).mul(0.2).add(mx_noise_float(p.mul(83)).mul(0.1)).add(1);
  const stone = a.color.mul(vec3(0.66, 0.68, 0.7)).mul(fine.color.g.mul(2.4).add(0.6)).mul(patch.mul(0.28).add(1));
  const weathered = smoothstep(-0.35, 0.35, patch.add(mx_noise_float(p.mul(0.8).add(11))).add(float(0.7).sub(inside.mul(1.3))));
  const mixed = mix(stone, b.color.mul(0.85), weathered.mul(float(1).sub(inside.mul(0.55))));
  const rock = mix(mixed, vec3(luminance(mixed)), inside.mul(0.55).add(0.12));

  const damp = smoothstep(1.25, 0.1, p.y.add(patch.mul(0.45))).mul(inside).max(smoothstep(0.75, 0.25, open).mul(0.6));
  const run = mx_noise_float(vec3(p.x.mul(9), p.y.mul(0.8), p.z.mul(9)).add(mx_noise_float(p.mul(3)).mul(0.5)));
  const streak = smoothstep(0.32, 0.55, run).mul(smoothstep(0.75, 0.2, n.y.abs())).mul(inside).mul(smoothstep(-0.2, 0.3, mx_noise_float(p.mul(1.1).add(5))));

  const clump = mx_noise_float(p.mul(5.5)).add(mx_noise_float(p.mul(19)).mul(0.6)).add(mx_noise_float(p.mul(67)).mul(0.35));
  const nearLight = smoothstep(-2.4, -4.8, p.z).max(float(1).sub(inside));
  const moss = smoothstep(0.15, 0.6, n.y.add(clump.mul(0.55)).sub(0.3)).mul(nearLight.mul(0.85).add(0.15));
  const green = mix(vec3(0.02, 0.036, 0.007), vec3(0.082, 0.11, 0.017), smoothstep(-0.4, 0.6, clump)).mul(mx_noise_float(p.mul(160)).mul(0.9).add(1));

  const dark = open.mul(0.65).add(0.35).mul(float(1).sub(crack.mul(0.55)));
  const stoneColor = rock.mul(grain).mul(dark).mul(float(1).sub(damp.mul(0.6))).mul(float(1).sub(streak.mul(0.45))).mul(float(1).sub(inside.mul(0.45)));

  const material = new MeshStandardNodeMaterial();
  material.colorNode = mix(stoneColor, green.mul(dark), moss);
  material.roughnessNode = mix(mix(mix(float(1), float(0.93), damp), float(0.86), streak), float(1), moss);
  material.aoNode = open.mul(0.6).add(0.4);
  // Weak inside, because a lamp that grazes the finest grain turns it into white specks.
  const finest = float(1).sub(inside.mul(0.65));
  const bumpy = a.normal.add(fine.normal.sub(n).mul(finest)).add(vec3(mx_noise_float(p.mul(61)), mx_noise_float(p.mul(61).add(9)), mx_noise_float(p.mul(61).add(17))).mul(finest.mul(0.12)));
  const soft = vec3(mx_noise_float(p.mul(27)), mx_noise_float(p.mul(27).add(3)), mx_noise_float(p.mul(27).add(7))).mul(0.6);
  material.normalNode = inView(normalize(mix(mix(bumpy, b.normal.add(fine.normal.sub(n)), weathered.mul(float(1).sub(inside))), n.add(soft), moss)));
  material.receivedShadowPositionNode = p.add(sunWorld.mul(0.03));
  material.mrtNode = ownSpeed(p, p);
  return material;
}

function rockMesh(data, material) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('open', new BufferAttribute(data.open, 1));
  geometry.setAttribute('crack', new BufferAttribute(data.crack, 1));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true });
  return mesh;
}

// The scans are open at the back, so that side has to stay buried in the rock.
const CLIFFS = [
  { model: 'rock_face_02', at: [-2.75, -0.2, -3.95], facing: [-0.45, 0, -1], size: 0.85 },
  { model: 'rock_face_02', at: [2.75, -0.25, -3.85], facing: [0.6, 0, -1], size: 1 },
  { model: 'rock_face_01', at: [4.2, -0.2, -0.8], facing: [1, 0.1, -0.2], size: 0.7 },
  { model: 'rock_face_01', at: [-4.2, -0.3, -0.2], facing: [-1, 0.15, -0.3], size: 0.75 },
];

function frontOf(geometry) {
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const sum = new Vector3();
  for (let f = 0; f < index.count; f += 3) {
    a.fromBufferAttribute(at, index.getX(f));
    b.fromBufferAttribute(at, index.getX(f + 1));
    c.fromBufferAttribute(at, index.getX(f + 2));
    sum.add(b.sub(a).cross(c.sub(a)));
  }
  return sum.normalize();
}

function cliffMaterial(old) {
  const material = new MeshStandardNodeMaterial({ normalMap: old.normalMap, roughness: 0.92 });
  material.normalScale.set(1.4, 1.4);
  const grain = mx_noise_float(positionWorld.mul(31)).mul(0.3).add(mx_noise_float(positionWorld.mul(120)).mul(0.3)).add(1);
  const patch = mx_noise_float(positionWorld.mul(3.2)).add(mx_noise_float(positionWorld.mul(17)).mul(0.6));
  const moss = smoothstep(0.3, 0.75, normalWorldGeometry.y.mul(0.8).add(patch.mul(0.55)));
  const green = mix(vec3(0.02, 0.036, 0.007), vec3(0.08, 0.108, 0.017), smoothstep(-0.4, 0.6, patch));
  material.colorNode = mix(texture(old.map).rgb.mul(0.58), green, moss).mul(grain);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  material.receivedShadowPositionNode = positionWorld.add(sunWorld.mul(0.04));
  return material;
}

async function cliffs() {
  const names = [...new Set(CLIFFS.map((c) => c.model))];
  const models = await Promise.all(names.map(loadModel));
  const materials = new Map();
  return CLIFFS.map(({ model, at, facing, size }) => {
    const part = models[names.indexOf(model)][0];
    stood(part);
    const front = frontOf(part.geometry);
    const want = new Vector3(...facing).normalize();
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(want.x, want.z) - Math.atan2(front.x, front.z));
    if (!materials.has(model)) materials.set(model, cliffMaterial(part.material));
    const mesh = new Mesh(part.geometry, materials.get(model));
    mesh.position.set(...at);
    mesh.quaternion.copy(turn);
    mesh.scale.setScalar(size);
    mesh.updateMatrixWorld(true);
    clearTheWay(mesh);
    Object.assign(mesh, { castShadow: true, receiveShadow: true });
    return mesh;
  });
}

// Whole corners of a scan may reach into the mouth, so what comes near the eyes is folded away.
function clearTheWay(mesh) {
  const geometry = mesh.geometry.clone();
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const p = new Vector3();
  const near = new Uint8Array(at.count);
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
    near[i] = nearEye([p.x, p.y, p.z]) ? 1 : 0;
  }
  const kept = [];
  for (let f = 0; f < index.count; f += 3) {
    const three = [index.getX(f), index.getX(f + 1), index.getX(f + 2)];
    if (!three.some((i) => near[i])) kept.push(...three);
  }
  geometry.setIndex(kept);
  mesh.geometry = geometry;
}

export function ceilingAt(x, z, from = 1.3) {
  for (let y = from; y < 3.8; y += 0.02) if (rockAt([x, y, z]) < 0) return y;
  return null;
}

function tube(points, thick, random) {
  const curve = new CatmullRomCurve3(points);
  const geometry = new TubeGeometry(curve, 24, thick, 5, false);
  const at = geometry.getAttribute('position');
  const centre = new Vector3();
  const p = new Vector3();
  for (let i = 0; i < at.count; i++) {
    const t = Math.floor(i / 6) / 24;
    curve.getPointAt(Math.min(1, t), centre);
    p.fromBufferAttribute(at, i).sub(centre).multiplyScalar((1 - 0.85 * t) * (0.8 + random() * 0.4)).add(centre);
    at.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function hangingRoots() {
  const random = randomFrom(71);
  const material = new MeshStandardNodeMaterial({ roughness: 0.95 });
  const grain = mx_noise_float(positionWorld.mul(vec3(90, 22, 90))).mul(0.55).add(1);
  material.colorNode = mix(vec3(0.028, 0.017, 0.01), vec3(0.11, 0.075, 0.045), mx_noise_float(positionWorld.mul(14)).add(0.5)).mul(grain);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  const tubes = [];
  for (let k = 0; k < 46; k++) {
    const x = (random() < 0.5 ? -1 : 1) * (0.25 + random() * 1.35) + 0.15;
    const z = -4.55 - random() * 1.15;
    const top = ceilingAt(x, z);
    if (!top || top > 2.9) continue;
    const long = Math.min(top - 1.32, 0.12 + random() ** 2 * 0.85);
    if (long < 0.08) continue;
    const points = [new Vector3(x, top + 0.08, z)];
    for (let i = 1; i <= 4; i++) {
      points.push(new Vector3(x + (random() - 0.5) * 0.13, top - (long * i) / 4, z + (random() - 0.5) * 0.11));
    }
    tubes.push(tube(points, 0.003 + random() ** 3 * 0.014, random));
  }
  const mesh = new Mesh(mergeGeometries(tubes), material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true });
  return mesh;
}

const FALL_EVERY = 4.2;

function drops() {
  const random = randomFrom(73);
  const spots = [];
  for (const [x, z] of [[-0.95, -3.2], [1.15, -2.4], [0.7, -4.6], [-1.3, -1.1], [1.5, -0.4]]) {
    const top = ceilingAt(x, z);
    if (top) spots.push({ x, z, top, offset: random() * FALL_EVERY });
  }
  const material = new MeshPhysicalNodeMaterial({ roughness: 0.04, metalness: 0, specularIntensity: 1 });
  material.colorNode = vec3(0.05);
  const glint = uniform(0.12);
  material.emissiveNode = vec3(0.5, 0.6, 0.7).mul(glint).mul(insideLight(positionWorld, normalWorldGeometry).sky);
  const mesh = new InstancedMesh(new SphereGeometry(0.0045, 8, 6), material, spots.length);
  mesh.frustumCulled = false;
  const m = new Matrix4();
  const still = new Quaternion();
  const update = (time) => {
    spots.forEach(({ x, z, top, offset }, i) => {
      // A drop swells at the rock for most of its time and then falls.
      const t = (time + offset) % FALL_EVERY;
      const fall = Math.max(0, t - (FALL_EVERY - 0.7));
      const y = Math.max(0.02, top - 0.012 - 4.9 * fall * fall);
      const swell = 0.4 + 0.6 * Math.min(1, t / (FALL_EVERY - 0.7));
      mesh.setMatrixAt(i, m.compose(new Vector3(x, y, z), still, new Vector3(swell, swell * (1 + fall * 5), swell)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}

export async function createCave(growing = growCave()) {
  const [data, face, lichen, scans] = await Promise.all([growing, loadSet('rock_face_03'), loadSet('mossy_rock'), cliffs()]);
  const rock = rockMesh(data, rockMaterial(face, lichen));
  const falling = drops();
  return { rock, data, meshes: [rock, ...scans, hangingRoots(), falling.mesh], update: falling.update };
}
