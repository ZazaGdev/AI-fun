import { Color, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { PLAYER, STEP } from '../sim/feel.js';
import { clear } from '../sim/geometry.js';
import { createKit } from './build.js';
import { bookGlove, gunGlove } from './glove.js';
import { createGunMaterial } from './guns.js';
import { SUN, SUN_COLOUR, SUN_POWER } from './light.js';
import { createMaterials } from './materials.js';

const REST = [0.17, -0.155, -0.43];
const clamp = (x) => Math.min(1, Math.max(0, x));
const soft = (x) => x * x * (3 - 2 * x);

const HOLDS = {
  gun: { glove: gunGlove, at: [0, 0, 0], turn: [0, 0, 0] },
  book: { glove: bookGlove, at: [0.03, -0.028, -0.03], turn: [0.24, 0.2, -0.22], size: 0.74 },
};

export function createHand(shapes, env) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(68, 16 / 9, 0.02, 4);
  const rig = new Group();
  const material = createGunMaterial(env);
  const materials = createMaterials(env, { walls: false });
  const holds = Object.fromEntries(Object.entries(HOLDS).map(([kind, { glove, at, turn, size = 1 }]) => {
    const kit = createKit();
    glove(kit);
    const fingers = new Group();
    fingers.add(...kit.meshes(materials, { casts: false, receives: false }));
    for (const mesh of fingers.children) mesh.matrixAutoUpdate = false;
    const thing = new Mesh(shapes[kind], material);
    const hold = new Group();
    hold.position.set(...at);
    hold.rotation.set(...turn);
    hold.scale.setScalar(size);
    hold.add(thing, fingers);
    rig.add(hold);
    return [kind, { hold, thing }];
  }));
  rig.scale.setScalar(1.05);
  const sun = new DirectionalLight(SUN_COLOUR, SUN_POWER);
  const sky = new HemisphereLight('#c4d8fa', '#cfc6b8', 2.1);
  scene.add(rig, sun, sun.target, sky);
  const back = new Quaternion();
  const way = new Vector3();
  const tint = new Color();
  let lit = 1;
  let kind = 'gun';

  return {
    scene,
    camera,
    rounds: (player) => (player.held?.kind === 'book' ? -1 : player.held?.rounds ?? -1),
    update(shown, history, view, level, hour = { sun: SUN, colour: SUN_COLOUR, power: SUN_POWER }) {
      const { fight } = shown;
      const { player } = fight;
      const thrown = clamp(player.sinceThrow / 0.28);
      const held = !!player.held;
      rig.visible = held || thrown < 1;
      if (!rig.visible) return false;
      // An empty book glove is a fan of bent tubes, so the hand that has thrown closes to the other one.
      kind = held ? player.held.kind : 'gun';

      back.copy(view.quaternion).invert();
      const eye = [shown.x, shown.eye ?? PLAYER.eye, shown.z];
      const sunward = [eye[0] + hour.sun.x * 30, eye[1] + hour.sun.y * 30, eye[2] + hour.sun.z * 30];
      // The beams of a glass roof are so thin that the hand would flicker at every step.
      const roofed = level.turn.there ? fight.boxes.filter((box) => box.kind !== 'beam') : level.boxes;
      const open = clear(eye, sunward, roofed.filter((box) => box.kind !== 'glass' && box.kind !== 'floor')) ? 1 : 0.18;
      lit = open;
      sun.position.copy(hour.sun).applyQuaternion(back);
      sun.color.copy(tint.set(hour.colour));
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
      for (const [name, { hold, thing }] of Object.entries(holds)) {
        hold.visible = name === kind;
        thing.visible = held;
      }
      rig.position.copy(way);
      rig.rotation.set(0.015 + pitch, 0.085, roll);
      return true;
    },
  };
}
