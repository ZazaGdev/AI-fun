import { AmbientLight, BoxGeometry, CylinderGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene, TorusGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PLAYER } from '../sim/feel.js';

// The own weapon is drawn after the room, over its own depth, so that it never sinks into a wall.
export function createWeapon() {
  const scene = new Scene();
  const dark = new MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.34, metalness: 0.7 });
  const glow = new MeshBasicMaterial({ color: 0x000000 });
  const gun = new Group();
  const part = (geometry, material, x, y, z, turn = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = turn;
    gun.add(mesh);
    return mesh;
  };
  part(new RoundedBoxGeometry(0.036, 0.046, 0.2, 3, 0.012), dark, 0, 0, 0);
  part(new CylinderGeometry(0.012, 0.014, 0.07, 24), dark, 0, 0.004, -0.128, Math.PI / 2);
  part(new TorusGeometry(0.014, 0.003, 8, 24), dark, 0, 0.004, -0.158);
  part(new RoundedBoxGeometry(0.03, 0.1, 0.042, 3, 0.012), dark, 0, -0.062, 0.066, -0.3);
  part(new TorusGeometry(0.022, 0.003, 8, 24, Math.PI), dark, 0, -0.028, 0.022, 0).rotation.set(0, Math.PI / 2, Math.PI);
  part(new BoxGeometry(0.006, 0.009, 0.014), dark, 0, 0.027, -0.085);
  const strip = part(new BoxGeometry(0.0375, 0.0035, 0.13), glow, 0, 0.008, 0);
  const tip = part(new CylinderGeometry(0.006, 0.006, 0.003, 16), glow, 0, 0.004, -0.165, Math.PI / 2);
  gun.position.set(0.19, -0.165, -0.5);
  gun.rotation.set(0.02, 0.07, 0);
  scene.add(gun);

  const sky = new DirectionalLight(0x6f8fc0, 0.5);
  sky.position.set(-1, 2, 0.5);
  const around = new AmbientLight(0x334466, 0.25);
  const fill = new DirectionalLight(0x000000, 1);
  fill.position.set(0, 0.4, -1);
  scene.add(sky, around, fill);

  return {
    scene,
    update(cooldown, sinceShot, tint) {
      const ready = 1 - Math.min(1, Math.max(0, cooldown / PLAYER.reload));
      const full = ready >= 1 ? 1 : ready * ready * 0.45;
      glow.color.setRGB(0.06 * full + 0.004, 0.75 * full + 0.008, 0.52 * full + 0.03);
      strip.scale.z = 0.08 + 0.92 * ready;
      strip.position.z = 0.065 * (1 - strip.scale.z);
      tip.visible = ready >= 1;
      const kick = Math.exp(-Math.max(0, sinceShot) * 18);
      gun.position.z = -0.5 + 0.05 * kick;
      gun.rotation.x = 0.02 + 0.16 * kick;
      fill.color.setRGB(Math.min(1.5, tint[0]), Math.min(1.5, tint[1]), Math.min(1.5, tint[2]));
      return full;
    },
  };
}
