import { Group, InstancedMesh, Matrix4, Mesh, Object3D } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function joined(...groups) {
  const byMaterial = new Map();
  for (const mesh of groups.flatMap((g) => g.children)) {
    if (!byMaterial.has(mesh.material)) byMaterial.set(mesh.material, []);
    byMaterial.get(mesh.material).push(mesh);
  }
  const group = new Group();
  for (const [material, meshes] of byMaterial) {
    const mesh = new Mesh(mergeGeometries(meshes.map((m) => m.geometry)), material);
    mesh.castShadow = meshes[0].castShadow;
    mesh.receiveShadow = meshes[0].receiveShadow;
    group.add(mesh);
  }
  return group;
}

// Like parts share one draw. Each copy stands where its own socket stands, and the socket hangs in the part's group,
// so that a part still moves on its own.
export function createInstances() {
  const sockets = new Map();
  const meshes = [];
  const inverse = new Matrix4();
  const matrix = new Matrix4();
  return {
    put(template, parent) {
      for (const mesh of template.isMesh ? [template] : template.children) {
        const socket = new Object3D();
        socket.position.copy(mesh.position);
        socket.quaternion.copy(mesh.quaternion);
        parent.add(socket);
        if (!sockets.has(mesh)) sockets.set(mesh, []);
        sockets.get(mesh).push(socket);
      }
    },
    build(root) {
      for (const [template, at] of sockets) {
        const mesh = new InstancedMesh(template.geometry, template.material, at.length);
        mesh.name = template.parent?.name ?? '';
        mesh.castShadow = template.castShadow;
        mesh.receiveShadow = template.receiveShadow;
        // The bound would be measured once, with the parts at home.
        mesh.frustumCulled = false;
        root.add(mesh);
        meshes.push([mesh, at]);
      }
    },
    sync(root) {
      root.updateMatrixWorld();
      inverse.copy(root.matrixWorld).invert();
      for (const [mesh, at] of meshes) {
        at.forEach((socket, i) => mesh.setMatrixAt(i, matrix.multiplyMatrices(inverse, socket.matrixWorld)));
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
