import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Matrix4, SRGBColorSpace, TextureLoader, Vector3 } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadTexture(url, colorSpace = SRGBColorSpace) {
  let made;
  try {
    made = await new TextureLoader().loadAsync(url);
  } catch {
    throw new Error(`The texture ${url} is missing: it belongs in public/textures, docs/CREDITS.md names its source.`);
  }
  Object.assign(made, { colorSpace, flipY: false, anisotropy: 8 });
  return made;
}

// Plain floats, because the files are quantised and a matrix cannot be applied to small integers.
function plain(mesh) {
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const from = mesh.geometry.getAttribute(name);
    if (!from) continue;
    const data = new Float32Array(from.count * from.itemSize);
    for (let i = 0; i < from.count; i++) {
      for (let c = 0; c < from.itemSize; c++) data[i * from.itemSize + c] = from.getComponent(i, c);
    }
    geometry.setAttribute(name, new BufferAttribute(data, from.itemSize));
  }
  geometry.setIndex(mesh.geometry.getIndex().clone());
  geometry.applyMatrix4(mesh.matrixWorld);
  return geometry;
}

const loaded = new Map();

export function loadModel(name) {
  if (!loaded.has(name)) loaded.set(name, readModel(name));
  return loaded.get(name);
}

async function readModel(name) {
  let file;
  try {
    file = await loader.loadAsync(`./models/${name}.glb`);
  } catch (error) {
    throw new Error(`The model ${name} did not load (${error.message}): it belongs in public/models, docs/CREDITS.md names its source.`);
  }
  file.scene.updateMatrixWorld(true);
  const parts = [];
  file.scene.traverse((node) => {
    if (node.isMesh) parts.push({ name: node.name, group: node.parent?.name, geometry: plain(node), material: node.material });
  });
  return parts;
}

// The height is left as scanned, because a file's own zero is where the thing met the ground.
export function stood(part) {
  part.geometry.computeBoundingBox();
  const { min, max } = part.geometry.boundingBox;
  part.geometry.applyMatrix4(new Matrix4().makeTranslation(-(min.x + max.x) / 2, 0, -(min.z + max.z) / 2));
  return part;
}

export function coneGeometry() {
  const geometry = new IcosahedronGeometry(1, 4);
  const at = geometry.getAttribute('position');
  const p = new Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    const turn = Math.atan2(p.y, p.z);
    const scales = 0.8 + 0.6 * Math.max(0, Math.sin(p.x * 13 + turn * 5)) * Math.max(0, Math.sin(p.x * 13 - turn * 8));
    const taper = 1 - 0.3 * Math.max(0, p.x);
    at.setXYZ(i, p.x * 0.05, p.y * 0.019 * scales * taper + 0.02, p.z * 0.019 * scales * taper);
  }
  geometry.computeVertexNormals();
  return geometry;
}
