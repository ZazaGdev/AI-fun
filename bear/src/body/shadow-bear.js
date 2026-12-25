import { CapsuleGeometry, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { SHADOW_ONLY } from '../picture/sun.js';

export function createShadowBear() {
  const group = new Group();
  const material = new MeshBasicNodeMaterial();
  const add = (geometry, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.layers.set(SHADOW_ONLY);
    group.add(mesh);
    return mesh;
  };
  const ball = new SphereGeometry(1, 24, 16);
  const leg = new CapsuleGeometry(0.11, 0.42, 6, 12);
  add(ball, 0, 0.62, 0.95, 0.38, 0.36, 0.62);
  add(ball, 0, 0.72, 0.17, 0.17, 0.15, 0.17);
  for (const side of [-1, 1]) add(ball, side * 0.13, 0.9, 0.2, 0.055, 0.065, 0.03);
  const legs = [-1, 1].map((side) => add(leg, side * 0.22, 0.3, 1.35));
  return {
    group,
    update(head, time) {
      group.position.set(head.x, head.y - 0.65, head.z);
      group.rotation.y = head.yaw;
      legs.forEach((mesh, i) => {
        mesh.position.z = 1.35 + Math.sin((time / 1.2 + i * 0.5) * Math.PI * 2) * 0.2;
      });
    },
  };
}
