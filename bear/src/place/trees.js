import { InstancedMesh, Matrix4, NoColorSpace, Quaternion, Vector3 } from 'three/webgpu';
import { barkMaps, deadTwigs, scanMaterial, stems } from './bark.js';
import { cardMesh } from './cards.js';
import { groundHeight } from './ground-height.js';
import { loadModel, loadTexture } from './models.js';
import { randomFrom } from './noise.js';
import { offWay } from './path.js';

const UP = new Vector3(0, 1, 0);

// The moss strands must know the flare, otherwise they stay buried under it.
function footPoints(geometry, mesh, list, random) {
  const at = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const index = geometry.getIndex();
  const out = [];
  const m = new Matrix4();
  const [a, b, c, p, n] = Array.from({ length: 5 }, () => new Vector3());
  list.forEach((tree, i) => {
    if (offWay(tree.x, tree.z) > 4) return;
    mesh.getMatrixAt(i, m);
    for (let f = 0; f < index.count; f += 3) {
      const [i0, i1, i2] = [index.getX(f), index.getX(f + 1), index.getX(f + 2)];
      a.fromBufferAttribute(at, i0);
      b.fromBufferAttribute(at, i1);
      c.fromBufferAttribute(at, i2);
      if (Math.min(a.y, b.y, c.y) > 0.55) continue;
      n.fromBufferAttribute(normal, i0);
      if (n.y < 0.12) continue;
      const area = p.copy(b).sub(a).cross(c.clone().sub(a)).length() / 2;
      for (let k = area * 2600 * tree.size ** 2 * Math.min(1, n.y * 2); k > random(); k--) {
        let [u, v] = [random(), random()];
        if (u + v > 1) [u, v] = [1 - u, 1 - v];
        p.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v).applyMatrix4(m);
        if (p.y < groundHeight(p.x, p.z) - 0.02) continue;
        const up = n.clone().transformDirection(m);
        out.push({ x: p.x, y: p.y, z: p.z, up: [up.x, up.y, up.z] });
      }
    }
  });
  return out;
}

// Old trunks stand on a flare of roots, which the scan is cut off above.
function flare(geometry, high, wide) {
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    let [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    // The scan stands on a disc of its own forest floor, up to 2.6 m wide, so that must be drawn in or it lies like a slab.
    const out = Math.hypot(x, z) - 0.42;
    if (y < 0.45 && out > 0) {
      const keep = 1 - (out * 0.85) / (out + 0.42);
      [x, y, z] = [x * keep, y - out * 0.45, z * keep];
      at.setXYZ(i, x, y, z);
    }
    const low = Math.max(0, 1 - Math.max(0, y) / high);
    if (!low) continue;
    const turn = Math.atan2(z, x);
    const lobes = Math.max(0, Math.sin(turn * 5 + 1)) ** 2 + 0.6 * Math.max(0, Math.sin(turn * 3 + 4)) ** 2;
    const grow = 1 + low ** 2.5 * wide * (0.3 + lobes);
    at.setXYZ(i, x * grow, y, z * grow);
  }
  geometry.computeVertexNormals();
}

function placed(mesh, list, sizeOf = (t) => t.size) {
  const m = new Matrix4();
  const turn = new Quaternion();
  list.forEach((tree, i) => {
    const size = sizeOf(tree);
    m.compose(new Vector3(tree.x, tree.y, tree.z), turn.setFromAxisAngle(UP, tree.turn), new Vector3(size, size, size));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return mesh;
}

export async function createTrees(wood) {
  const [parts, cards, colors, normals] = await Promise.all([
    loadModel('fir_trunks'),
    fetch('./models/fir_cards.json').then((answer) => answer.json()),
    loadTexture('./textures/fir_twigs.webp'),
    loadTexture('./textures/fir_twigs_nor.webp', NoColorSpace),
  ]);
  const meshes = [];
  const feet = [];
  const random = randomFrom(59);
  const maps = barkMaps(parts);
  for (const part of parts) {
    const kind = ['a', 'b'].find((k) => part.group === k || part.name === k);
    if (!kind) throw new Error(`The mesh ${part.name} of fir_trunks.glb belongs to no tree: its node or its parent must be named a or b.`);
    const list = wood.near.filter((tree) => tree.kind === kind);
    if (/trunk/.test(part.material.name)) flare(part.geometry, 0.85, kind === 'a' ? 0.45 : 0.9);
    const material = scanMaterial(part.material, maps, { plain: /trunk/.test(part.material.name), mossy: /dead/.test(part.material.name) ? 0.1 : 0.55 });
    const mesh = placed(new InstancedMesh(part.geometry, material, list.length), list);
    if (/trunk/.test(part.material.name)) feet.push(...footPoints(part.geometry, mesh, list, random));
    meshes.push(mesh);
  }

  meshes.push(stems(wood.far, maps));
  meshes.push(stems(wood.poles, maps, { sides: 8, rings: 10, seed: 49 }));
  meshes.push(stems(wood.young, maps, { sides: 6, rings: 6, seed: 51 }));
  meshes.push(deadTwigs([...wood.far, ...wood.poles], maps));
  meshes.push(cardMesh(cards, wood, colors, normals));
  meshes.feet = feet;
  return meshes;
}
