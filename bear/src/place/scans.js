import { Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { positionWorld } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ownSpeed } from '../picture/frame.js';
import { PERIOD, groundHeight } from './ground-height.js';

const PLACED = [
  ['rock_moss_set_01', 'rock04', 0.42, -0.72, -2.55, 0.7, 0.35],
  ['rock_moss_set_01', 'rock02', 0.3, 0.66, -3.7, 2.4, 0.3],
  ['rock_moss_set_01', 'rock06', 0.7, 1.35, -1.2, 4.1, 0.4],
  ['rock_moss_set_01', 'rock01', 0.6, -1.6, -5.6, 1.2, 0.35],
  ['bark_debris_01', '_c', 0.42, 0.47, -1.75, 0.5, 0.25],
  ['bark_debris_01', '_b', 0.34, -0.5, -4.4, 1.9, 0.25],
];

export async function createScans() {
  const loader = new GLTFLoader();
  const names = [...new Set(PLACED.map((p) => p[0]))];
  const files = await Promise.all(names.map((name) => loader.loadAsync(`./models/${name}/${name}.gltf`)));
  const materials = new Map();
  const made = [];
  for (const [model, part, size, x, z, turn, sink] of PLACED) {
    let found = null;
    files[names.indexOf(model)].scene.traverse((node) => {
      if (node.isMesh && node.name.endsWith(part)) found = node;
    });
    if (!found) throw new Error(`The model ${model} has no mesh ending in ${part}: check the names in its gltf file.`);
    const old = found.material;
    if (!materials.has(old)) {
      const material = new MeshStandardNodeMaterial({
        map: old.map, normalMap: old.normalMap, roughnessMap: old.roughnessMap, roughness: old.roughness,
      });
      material.normalScale.copy(old.normalScale);
      material.mrtNode = ownSpeed(positionWorld, positionWorld);
      materials.set(old, material);
    }
    found.geometry.computeBoundingBox();
    const box = found.geometry.boundingBox;
    const scale = size / Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    for (const offset of [0, -PERIOD]) {
      const mesh = new Mesh(found.geometry, materials.get(old));
      mesh.scale.setScalar(scale);
      mesh.rotation.y = turn;
      mesh.position.set(x, groundHeight(x, z) - (box.min.y + (box.max.y - box.min.y) * sink) * scale, z + offset);
      Object.assign(mesh, { castShadow: true, receiveShadow: true });
      made.push(mesh);
    }
  }
  return made;
}
