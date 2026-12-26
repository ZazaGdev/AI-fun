import { Group, Mesh } from 'three/webgpu';

// Two materials for one shape, because even a skipped branch in every blade's every corner costs time while nothing has gone off.
export function twinned(quiet, struck) {
  quiet.userData.twin = struck;
  return quiet;
}

// Two meshes and not one whose material is swapped, because three drops what it built for the other material and builds it
// anew at the first blast, which stops the game for more than a second.
export function createTwins(scene, prepare) {
  let groups = null;
  const pairs = [];

  function split() {
    groups = { calm: new Group(), hit: new Group() };
    const found = [];
    scene.traverse((object) => object.material?.userData.twin && found.push(object));
    for (const mesh of found) {
      prepare?.(mesh.material.userData.twin);
      const other = new Mesh(mesh.geometry, mesh.material.userData.twin);
      const { castShadow, receiveShadow, frustumCulled } = mesh;
      Object.assign(other, { castShadow, receiveShadow, frustumCulled });
      groups.calm.add(mesh);
      groups.hit.add(other);
      pairs.push([mesh, other]);
    }
    scene.add(groups.calm, groups.hit);
  }

  function show(calm, hit) {
    if (!groups) split();
    groups.calm.visible = calm;
    groups.hit.visible = hit;
    for (const [mesh, other] of pairs) other.visible = mesh.visible;
  }

  return {
    set: (struck) => show(!struck, struck),
    // Both for one picture at loading, so that each has been built before it is needed.
    warm: () => show(true, true),
  };
}
