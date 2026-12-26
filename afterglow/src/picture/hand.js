import { CapsuleGeometry, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { PLAYER, STEP } from '../sim/feel.js';
import { clear } from '../sim/geometry.js';
import { createKit } from './build.js';
import { PALETTE } from './colours.js';
import { createGunMaterial } from './guns.js';
import { SUN_COLOUR, SUN_POWER } from './light.js';
import { createMaterials } from './materials.js';

const REST = [0.17, -0.155, -0.43];
const clamp = (x) => Math.min(1, Math.max(0, x));
const soft = (x) => x * x * (3 - 2 * x);
const UP = new Vector3(0, 1, 0);

// Must follow the rake of the grip in gun-model.js, or the fingers float off it or sink in.
const gripFront = (y) => 0.012 - 0.266 * (y + 0.042);

// Greyer than the place, or in full sun the fingers run together into one white lump.
function glove(kit) {
  const cloth = '#9fa7b3';
  const shade = '#8b93a1';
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
  const finger = (points, radius, hex) => points.slice(1).forEach((to, i) => limb(points[i], to, radius * (1 - i * 0.06), hex));

  [0.0086, 0.0083, 0.0074].forEach((radius, i) => {
    const y = -0.029 - i * 0.0176;
    const front = gripFront(y) - radius * 0.7;
    // Far back along the other side of the grip, or only the tips show from the eye and read as three beads.
    finger([[0.022, y + 0.004, front + 0.04], [0.0225, y + 0.001, front + 0.007], [0.012, y, front - 0.001], [-0.012, y - 0.001, front], [-0.0205, y - 0.001, front + 0.015], [-0.0212, y - 0.003, front + 0.034]], radius, i % 2 ? shade : cloth);
  });
  finger([[0.024, -0.006, 0.052], [0.0235, 0.008, 0.022], [0.0222, 0.013, -0.008], [0.0214, 0.0145, -0.036]], 0.0084, shade);
  finger([[0.002, -0.012, 0.07], [-0.015, 0.003, 0.054], [-0.0215, 0.01, 0.028], [-0.0208, 0.012, 0.004]], 0.0095, cloth);

  kit.slab('paint', [0.02, -0.04, 0.054], [0.019, 0.072, 0.042], cloth, [-0.27, 0.06, 0], 0.009);
  limb([0.015, -0.01, 0.056], [0.001, -0.014, 0.064], 0.0095);
  limb([0.01, -0.052, 0.068], [0.022, -0.068, 0.09], 0.016);
  limb([0.02, -0.064, 0.088], [0.05, -0.108, 0.172], 0.0215);
  kit.put('paint', new CylinderGeometry(0.0305, 0.0315, 0.036, 24), PALETTE.dark, { position: [0.053, -0.11, 0.177], rotation: [2.2, 0, -0.36] });
  kit.put('paint', new CylinderGeometry(0.0335, 0.0335, 0.007, 24), PALETTE.tintDeep, { position: [0.058, -0.117, 0.188], rotation: [2.2, 0, -0.36] });
  limb([0.064, -0.124, 0.2], [0.2, -0.29, 0.54], 0.033, '#c3cbd4');
}

export function createHand(gunGeometry, env) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(68, 16 / 9, 0.02, 4);
  const rig = new Group();
  const gun = new Mesh(gunGeometry, createGunMaterial(env));
  const kit = createKit();
  glove(kit);
  const hand = new Group();
  hand.add(...kit.meshes(createMaterials(env, { walls: false }), { casts: false, receives: false }));
  for (const mesh of hand.children) mesh.matrixAutoUpdate = false;
  rig.add(gun, hand);
  rig.scale.setScalar(1.05);
  const sun = new DirectionalLight(SUN_COLOUR, SUN_POWER);
  const sky = new HemisphereLight('#c4d8fa', '#cfc6b8', 2.1);
  scene.add(rig, sun, sun.target, sky);
  const back = new Quaternion();
  const way = new Vector3();
  let lit = 1;
  const tint = new Color();

  return {
    scene,
    camera,
    rounds: (player) => player.held?.rounds ?? -1,
    update(shown, history, view, level, hour) {
      const { fight } = shown;
      const { player } = fight;
      const thrown = clamp(player.sinceThrow / 0.28);
      const held = !!player.held;
      rig.visible = held || thrown < 1;
      if (!rig.visible) return false;

      back.copy(view.quaternion).invert();
      const eye = [shown.x, shown.eye ?? PLAYER.eye, shown.z];
      const sunward = [eye[0] + hour.sun.x * 30, eye[1] + hour.sun.y * 30, eye[2] + hour.sun.z * 30];
      const open = clear(eye, sunward, level.boxes.filter((box) => box.kind !== 'glass' && box.kind !== 'floor')) ? 1 : 0.18;
      lit = open;
      sun.position.copy(hour.sun).applyQuaternion(back);
      sun.color.copy(hour.colour.isColor ? hour.colour : tint.set(hour.colour));
      sun.intensity = hour.power * 0.72 * lit;
      sky.position.set(0, 1, 0).applyQuaternion(back);

      const kick = Math.exp(-Math.max(0, player.sinceShot) * 16);
      const since = history.took && held ? (fight.steps - history.took.step) * STEP : 1;
      const raised = soft(clamp(since / 0.22));
      way.set(REST[0], REST[1] - (1 - raised) * 0.22, REST[2] + kick * 0.055);
      let pitch = kick * 0.24 - (1 - raised) * 0.7;
      let roll = 0;
      if (!held) {
        // A push forward and then down out of the picture: turning the rig far would swing the forearm across the whole view.
        const push = Math.sin(clamp(thrown * 2) * Math.PI * 0.5);
        const gone = soft(clamp((thrown - 0.4) / 0.6));
        way.set(REST[0] - push * 0.05, REST[1] + push * 0.035 - gone * 0.3, REST[2] - push * 0.09);
        pitch = -push * 0.22 - gone * 0.2;
        roll = push * 0.25;
      }
      gun.visible = held;
      rig.position.copy(way);
      rig.rotation.set(0.015 + pitch, 0.085, roll);
      return true;
    },
  };
}
