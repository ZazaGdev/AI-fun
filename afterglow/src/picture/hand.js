import { CapsuleGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3 } from 'three';
import { PLAYER, STEP } from '../sim/feel.js';
import { clear } from '../sim/geometry.js';
import { createKit } from './build.js';
import { PALETTE } from './colours.js';
import { createGunMaterial } from './guns.js';
import { SUN, SUN_COLOUR, SUN_POWER } from './light.js';
import { createMaterials } from './materials.js';

const REST = [0.17, -0.155, -0.43];
const clamp = (x) => Math.min(1, Math.max(0, x));
const soft = (x) => x * x * (3 - 2 * x);
const UP = new Vector3(0, 1, 0);

function glove(kit) {
  const cloth = '#d6d9dd';
  const limb = (from, to, radius, hex = cloth) => {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const way = b.clone().sub(a);
    const geometry = new CapsuleGeometry(radius, way.length(), 5, 14);
    const turn = new Quaternion().setFromUnitVectors(UP, way.clone().normalize());
    geometry.applyQuaternion(turn);
    geometry.translate(...a.add(b).multiplyScalar(0.5).toArray());
    kit.put('paint', geometry, hex);
  };
  const lump = (position, scale) => kit.put('paint', new SphereGeometry(1, 20, 14), cloth, { position, scale });

  lump([0.012, -0.04, 0.066], [0.03, 0.05, 0.034]);
  lump([0.016, -0.062, 0.084], [0.028, 0.035, 0.035]);
  for (let i = 0; i < 3; i++) {
    const y = -0.018 - i * 0.024;
    limb([0.028, y, 0.05 + i * 0.008], [0.018, y - 0.002, 0.004 + i * 0.008], 0.0118);
    limb([0.018, y - 0.002, 0.004 + i * 0.008], [-0.016, y - 0.004, 0.008 + i * 0.008], 0.0108);
  }
  limb([0.024, 0.014, 0.046], [0.022, 0.01, -0.006], 0.0105);
  limb([0.022, 0.01, -0.006], [0.012, 0.008, -0.046], 0.0095);
  limb([-0.006, -0.01, 0.075], [-0.026, 0.006, 0.042], 0.0135);
  limb([-0.026, 0.006, 0.042], [-0.024, 0.01, 0.008], 0.0115);
  limb([0.016, -0.06, 0.09], [0.05, -0.105, 0.17], 0.031);
  kit.put('paint', new CylinderGeometry(0.042, 0.043, 0.034, 24), PALETTE.dark, { position: [0.054, -0.11, 0.178], rotation: [2.2, 0, -0.36] });
  limb([0.064, -0.124, 0.2], [0.15, -0.23, 0.42], 0.046, PALETTE.cool);
}

export function createHand(gunGeometry, env) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(68, 16 / 9, 0.02, 4);
  const rig = new Group();
  const gun = new Mesh(gunGeometry, createGunMaterial(env));
  const kit = createKit();
  glove(kit);
  const hand = new Group();
  hand.add(...kit.meshes(createMaterials(env), { casts: false, receives: false }));
  for (const mesh of hand.children) mesh.matrixAutoUpdate = false;
  rig.add(gun, hand);
  rig.scale.setScalar(1.05);
  const sun = new DirectionalLight(SUN_COLOUR, SUN_POWER);
  const sky = new HemisphereLight('#c4d8fa', '#cfc6b8', 2.1);
  scene.add(rig, sun, sun.target, sky);
  const back = new Quaternion();
  const way = new Vector3();
  let lit = 1;

  return {
    scene,
    camera,
    update(shown, history, view, level) {
      const { fight } = shown;
      const { player } = fight;
      const thrown = clamp(player.sinceThrow / 0.28);
      const held = !!player.held;
      rig.visible = held || thrown < 1;
      if (!rig.visible) return false;

      back.copy(view.quaternion).invert();
      const eye = [shown.x, shown.eye ?? PLAYER.eye, shown.z];
      const sunward = [eye[0] + SUN.x * 30, eye[1] + SUN.y * 30, eye[2] + SUN.z * 30];
      const open = clear(eye, sunward, level.boxes.filter((box) => box.kind !== 'glass' && box.kind !== 'floor')) ? 1 : 0.18;
      lit = open;
      sun.position.copy(SUN).applyQuaternion(back);
      sun.intensity = SUN_POWER * lit;
      sky.position.set(0, 1, 0).applyQuaternion(back);

      const kick = Math.exp(-Math.max(0, player.sinceShot) * 16);
      const since = history.took && held ? (fight.steps - history.took.step) * STEP : 1;
      const raised = soft(clamp(since / 0.22));
      way.set(REST[0], REST[1] - (1 - raised) * 0.22, REST[2] + kick * 0.055);
      let pitch = kick * 0.24 - (1 - raised) * 0.7;
      let roll = 0;
      if (!held) {
        const swing = Math.sin(thrown * Math.PI * 0.75);
        way.set(REST[0] - swing * 0.07, REST[1] + swing * 0.09 - soft(clamp((thrown - 0.5) * 2)) * 0.3, REST[2] - swing * 0.15);
        pitch = -thrown * 1.1;
        roll = thrown * 0.5;
      }
      gun.visible = held;
      rig.position.copy(way);
      rig.rotation.set(0.015 + pitch, 0.085, roll);
      return true;
    },
  };
}
