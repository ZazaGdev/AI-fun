import { HalfFloatType, PerspectiveCamera, Scene, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { PLAYER } from '../sim/feel.js';
import { viewBasis } from '../sim/geometry.js';
import { FIRST_TRAIN } from '../sim/levels/first-train.js';
import { colourAt } from './colours.js';
import { createFigures } from './figures.js';
import { FinishShader } from './finish.js';
import { createLightUniforms, LINE_GAIN, setLines, setPoints } from './lighting.js';
import { createRibbons } from './ribbons.js';
import { createRoomView } from './room-view.js';
import { createScaler } from './scaler.js';
import { createSparks } from './sparks.js';
import { adaptOf, brightestLines, createHistory } from './trails.js';
import { createWeapon } from './weapon.js';

const BLOOM = 0.46;

const doorLights = [FIRST_TRAIN.doors.west, FIRST_TRAIN.doors.east].map((door) => {
  const [x, z] = door.inside;
  return { at: [x, 2.1, z], colour: [0.012, 0.008, 0.05], size: 0.3 };
});

export function createPicture(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const scene = new Scene();
  const camera = new PerspectiveCamera(68, 16 / 9, 0.05, 80);
  camera.rotation.order = 'YXZ';

  const uniforms = createLightUniforms();
  const room = createRoomView(uniforms);
  const figures = createFigures(uniforms, scene);
  const ribbons = createRibbons();
  const sparks = createSparks();
  const weapon = createWeapon();
  scene.add(room.group, ribbons.mesh, sparks.points);

  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
  const world = new RenderPass(scene, camera);
  const own = new RenderPass(weapon.scene, camera);
  own.clear = false;
  own.clearDepth = true;
  const bloom = new UnrealBloomPass(new Vector2(1, 1), BLOOM, 0.5, 0.72);
  const finish = new ShaderPass(FinishShader);
  for (const pass of [world, own, bloom, finish]) composer.addPass(pass);

  // The weapon sits in camera space, so its scene looks through a camera that never moves.
  const still = new PerspectiveCamera(camera.fov, camera.aspect, 0.01, 4);
  own.camera = still;

  const history = createHistory();
  const scaler = createScaler();
  let width = 1;
  let height = 1;

  function resize(w = window.innerWidth, h = window.innerHeight) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5) * scaler.scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    for (const each of [camera, still]) {
      each.aspect = width / height;
      each.updateProjectionMatrix();
    }
  }

  function render(shown, { cold = 0, armed = true } = {}) {
    const { fight, time } = shown;
    history.read(fight);
    const eye = [shown.x, PLAYER.eye, shown.z];
    camera.position.set(...eye);
    camera.rotation.set(shown.pitch, shown.yaw, 0);
    camera.updateMatrixWorld();

    const { lights, put } = sparks.update(history, time);
    const bodies = figures.update(shown, history, put);
    ribbons.update(history.trails, time, eye);
    const lines = brightestLines(history.trails, time, eye);
    const adapt = adaptOf(lines);
    setLines(uniforms, lines);
    uniforms.uLineGain.value = LINE_GAIN * adapt;
    bloom.strength = BLOOM * (0.5 + 0.5 * adapt);

    const sinceShot = fight.player.sinceShot;
    const fresh = Math.exp(-Math.max(0, sinceShot) * 14);
    const { forward } = viewBasis(shown.yaw, shown.pitch);
    const hand = [eye[0] + forward[0] * 0.5, eye[1] - 0.2, eye[2] + forward[2] * 0.5];
    const around = [0.04, 0.035, 0.03];
    for (const light of [...lights, ...bodies]) {
      const d2 = (light.at[0] - eye[0]) ** 2 + (light.at[2] - eye[2]) ** 2 + 1;
      for (let i = 0; i < 3; i++) around[i] += light.colour[i] / d2;
    }
    for (const line of lines) {
      for (const piece of line.pieces) for (let i = 0; i < 3; i++) around[i] += piece[i] * 0.06 * adapt;
    }
    const full = weapon.update(fight.player.cooldown, sinceShot, around);
    const mine = colourAt('player', 0.05);
    const held = [{ at: hand, colour: [0.004, 0.038 * full + 0.008, 0.034 * full + 0.022], size: 0.5 }];
    if (fresh > 0.02 && history.trails.size) held.push({ at: hand, colour: mine.map((c) => c * fresh * 1.2), size: 0.3 });
    setPoints(uniforms, [...held, ...lights, ...bodies, ...doorLights]);

    sparks.finish(camera, height * renderer.getPixelRatio());
    own.enabled = armed;
    finish.uniforms.uCold.value = cold;
    finish.uniforms.uSeed.value = (Math.floor(time * 60) % 97) * 1.7;
    composer.render();
  }

  resize();

  return {
    renderer,
    camera,
    scene,
    room,
    uniforms,
    history,
    render,
    resize,
    get scale() { return scaler.scale; },
    took(seconds) {
      if (scaler.took(seconds)) resize(width, height);
    },
  };
}
