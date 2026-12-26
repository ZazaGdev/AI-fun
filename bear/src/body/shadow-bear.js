import { CapsuleGeometry, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { SHADOW_ONLY } from '../picture/sun.js';
import { groundHeight } from '../place/ground-height.js';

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
  // Heights from the eye, so that the body goes up and down with the head.
  const body = [
    add(ball, 0, -0.03, 0.95, 0.38, 0.36, 0.62),
    add(ball, 0, 0.07, 0.17, 0.17, 0.15, 0.17),
    ...[-1, 1].map((side) => add(ball, side * 0.13, 0.25, 0.2, 0.055, 0.065, 0.03)),
  ].map((mesh) => ({ mesh, up: mesh.position.y }));
  const legs = [-1, 1].map((side) => add(leg, side * 0.22, 0, 1.35));
  return {
    group,
    update(head, time) {
      const ground = groundHeight(head.x, head.z);
      const tall = head.y - ground;
      group.position.set(head.x, ground, head.z);
      group.rotation.y = head.yaw;
      for (const { mesh, up } of body) mesh.position.y = tall + up;
      legs.forEach((mesh, i) => {
        // From the ground up into the body; 0.64 is the capsule's own length.
        const long = Math.max(0.3, tall - 0.25);
        mesh.scale.y = long / 0.64;
        mesh.position.y = long / 2;
        mesh.position.z = 1.35 + Math.sin((time / 1.2 + i * 0.5) * Math.PI * 2) * 0.2;
      });
    },
  };
}
