import {
  BackSide, DirectionalLight, DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, Vector3,
} from 'three/webgpu';
import { float, mix, screenUV, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';

// A card of light seen only in reflections: soft towards its edges, so that the highlight it leaves on a bevel has no hard end.
function card(scene, { from, wide, high, colour = [1, 1, 1], strength, soft = 0.25, roll = 0 }) {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide });
  const fromEdge = vec2(0.5).sub(uv().sub(0.5).abs());
  material.colorNode = vec3(...colour).mul(strength).mul(smoothstep(0, soft, fromEdge.x)).mul(smoothstep(0, soft, fromEdge.y));
  const mesh = new Mesh(new PlaneGeometry(wide, high), material);
  mesh.position.copy(new Vector3(...from).normalize().multiplyScalar(10));
  mesh.lookAt(0, 0, 0);
  mesh.rotateZ(roll);
  scene.add(mesh);
}

// Black parts on black read only by what they mirror, so the room they mirror is made of a few bright cards.
function room(renderer) {
  const scene = new Scene();
  const dome = new MeshBasicNodeMaterial({ side: BackSide });
  dome.colorNode = vec3(0.006, 0.0075, 0.011);
  scene.add(new Mesh(new SphereGeometry(40, 32, 16), dome));

  card(scene, { from: [-0.25, 0.75, 0.62], wide: 9, high: 6, strength: 2.2, soft: 0.45 });
  card(scene, { from: [-0.85, 0.12, -0.52], wide: 0.9, high: 13, colour: [0.75, 0.83, 1], strength: 9 });
  card(scene, { from: [0.55, 0.15, -0.82], wide: 0.9, high: 13, colour: [0.8, 0.86, 1], strength: 7 });
  card(scene, { from: [-0.15, 0.92, -0.4], wide: 14, high: 3, strength: 3, soft: 0.4 });
  card(scene, { from: [-0.84, 0.16, 0.52], wide: 1.1, high: 11, strength: 1.3, soft: 0.5 });
  card(scene, { from: [0.93, 0.1, -0.33], wide: 0.7, high: 11, strength: 1.5, soft: 0.5 });
  card(scene, { from: [0.85, 0.05, 0.5], wide: 7, high: 8, colour: [0.7, 0.78, 1], strength: 0.16, soft: 0.5 });
  card(scene, { from: [0.2, -0.35, 0.92], wide: 14, high: 0.8, strength: 0.7, soft: 0.4 });
  card(scene, { from: [0.62, 0.62, 0.4], wide: 3, high: 8, strength: 0.5, soft: 0.5, roll: 0.5 });

  card(scene, { from: [0.42, 0.22, 0.88], wide: 1.3, high: 12, colour: [0.72, 0.8, 1], strength: 0.55, soft: 0.5, roll: -0.35 });
  card(scene, { from: [-0.05, 0.1, 1], wide: 16, high: 9, colour: [0.55, 0.65, 1], strength: 0.05, soft: 0.5 });

  card(scene, { from: [-1, 0.12, 0.08], wide: 1.6, high: 13, colour: [0.7, 0.8, 1], strength: 2.4, soft: 0.5 });
  card(scene, { from: [1, 0.12, 0.08], wide: 1.6, high: 13, colour: [0.7, 0.8, 1], strength: 1.8, soft: 0.5 });
  card(scene, { from: [0, 1, 0.12], wide: 12, high: 2.5, strength: 1.6, soft: 0.5 });

  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.015);
  generator.dispose();
  return target.texture;
}

export function createStudio(renderer, scene) {
  scene.environment = room(renderer);
  scene.environmentIntensity = 1.35;

  // Near black with a faint cool falloff behind the PC, and no floor.
  const from = screenUV.sub(vec2(0.5, 0.44)).mul(vec2(1, 1.25)).length();
  // Lighter in the opened state, or the black case and board have nothing to stand out from.
  const behind = uniform(1);
  scene.backgroundNode = mix(vec3(0.034, 0.046, 0.082).mul(behind), vec3(0.0026, 0.0032, 0.0054), smoothstep(float(0.02), float(0.72), from));

  const lamp = (from, colour, strength, more = 0) => {
    const light = new DirectionalLight(colour, strength);
    light.position.set(...from).normalize().multiplyScalar(40);
    light.userData = { strength, more };
    scene.add(light);
    return light;
  };
  const key = lamp([-0.2, 0.9, 0.62], 0xffffff, 2.6, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { near: 20, far: 62 });
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 3;
  const lamps = [
    key,
    // Turned down in the opened state: it skims whatever lies flat in the air and burns it out.
    lamp([-0.8, 0.07, -0.6], 0xbcd0ff, 2, -1.2),
    lamp([0.65, 0.07, -0.75], 0xc8d6ff, 1.4, 0.4),
    lamp([0.85, 0.05, 0.5], 0x9fb4ff, 1.1),
    // The neutral light from where the eye mostly stands, which parts in the air need to show their own colour.
    lamp([0.45, 0.4, 0.8], 0xd4d6da, 1.1, 10),
    // A part taken out hangs in the air and is seen from below as well.
    lamp([0.25, -0.75, 0.6], 0xc4c6cc, 1.5, 2.4),
    lamp([-1, 0.35, 0.12], 0xaebfee, 1),
    lamp([1, 0.35, 0.12], 0xaebfee, 0.6),
  ];

  let last = -1;
  return (open) => {
    if (open === last) return;
    last = open;
    for (const light of lamps) light.intensity = light.userData.strength + light.userData.more * open;
    scene.environmentIntensity = 1.35 + 2.1 * open;
    behind.value = 1 + 1.3 * open;
    // The shadows' window grows with the room the parts take, so that it stays sharp while the case is closed.
    const reach = 4.6 + 7 * open;
    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    key.shadow.camera.updateProjectionMatrix();
  };
}
