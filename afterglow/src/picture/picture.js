import {
  DepthTexture, HalfFloatType, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector2, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { PLAYER } from '../sim/feel.js';
import { viewBasis } from '../sim/geometry.js';
import { FIRST_TRAIN } from '../sim/levels/first-train.js';
import { createOcclusion } from './ao.js';
import { createCity } from './city.js';
import { createFigures } from './figures.js';
import { createFinish } from './finish.js';
import { createGuns } from './guns.js';
import { createHand } from './hand.js';
import { createHistory } from './history.js';
import { createLights } from './light.js';
import { createMarks } from './marks.js';
import { createMaterials } from './materials.js';
import { createScaler } from './scaler.js';
import { createBirds, createEnvironment, createFog, createSky } from './sky.js';
import { createStation } from './station/index.js';
import { createStairDoors } from './station/stair-doors.js';
import { createTrain } from './station/train.js';
import { createTrails } from './trails.js';
import { warningsOf } from './warnings.js';

const FOV = 68;

export function createPicture(canvas, level = FIRST_TRAIN) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = NoToneMapping;
  renderer.info.autoReset = false;

  const scene = new Scene();
  scene.fog = createFog();
  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.1, 500);
  camera.rotation.order = 'YXZ';

  let env = createEnvironment(renderer);
  const materials = createMaterials(env);
  const lights = createLights();
  const station = createStation(level, materials, env);
  const train = createTrain(level, materials);
  const stairDoors = createStairDoors(level, materials);
  const birds = createBirds();
  const figures = createFigures(level);
  const guns = createGuns(env);
  const trails = createTrails();
  const marks = createMarks(level, train.layout);
  const hand = createHand(guns.geometry, env);
  const sky = createSky();
  const city = createCity();
  scene.add(sky, ...lights.all, ...city, station.group, train.group, stairDoors.group, birds.mesh, figures.mesh, guns.mesh, trails.group, marks.group);

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1) });
  const occlusion = createOcclusion();
  const finish = createFinish();
  const history = createHistory(level);
  const scaler = createScaler();
  const drawn = new Vector2();
  let width = 1;
  let height = 1;

  function resize(w = window.innerWidth, h = window.innerHeight) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5) * scaler.scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(drawn);
    target.setSize(drawn.x, drawn.y);
    occlusion.setSize(drawn.x, drawn.y);
    finish.uniforms.uSize.value.copy(drawn);
    finish.uniforms.uPixel.value = drawn.y / height;
    for (const each of [camera, hand.camera]) {
      each.aspect = width / height;
      each.updateProjectionMatrix();
    }
  }

  function render(shown, { cold = 0, armed = true, warn = false } = {}) {
    const { fight, time } = shown;
    history.read(fight);
    const eye = [shown.x, shown.eye ?? PLAYER.eye, shown.z];
    const fov = shown.fov ?? FOV;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(...eye);
    camera.rotation.set(shown.pitch, shown.yaw, 0);
    camera.updateMatrixWorld();
    const point = (2 * Math.tan((fov * Math.PI) / 360)) / drawn.y;

    station.tick(time);
    birds.update(time);
    train.update(fight, time);
    stairDoors.update(history, time);
    guns.update(shown, history, figures.update(shown, history));
    trails.update(history, time, eye, point);
    marks.update(shown, history);
    const holding = armed && hand.update(shown, history, camera, level);

    renderer.info.reset();
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    occlusion.render(renderer, target, camera);
    if (holding) {
      renderer.setRenderTarget(target);
      renderer.clearDepth();
      renderer.render(hand.scene, hand.camera);
    }

    const dead = history.dead;
    if (dead) {
      const { right } = viewBasis(shown.yaw, 0);
      // The bullet flies along `dir`, so it came from the other side.
      finish.uniforms.uSide.value = -(dead.dir[0] * right[0] + dead.dir[2] * right[2]) >= 0 ? 1 : -1;
    }
    finish.warn(warn && cold === 0 ? warningsOf(fight, { x: shown.x, z: shown.z, eye: eye[1], yaw: shown.yaw, pitch: shown.pitch, fov, aspect: camera.aspect }) : []);
    finish.uniforms.uCold.value = cold;
    finish.uniforms.uRounds.value = armed && cold === 0 ? (fight.player.held?.rounds ?? -1) : -1;
    finish.render(renderer, target.texture);
  }

  // What was drawn into a texture is lost with the card, and three makes only its own textures again.
  canvas.addEventListener('webglcontextrestored', () => {
    const fresh = createEnvironment(renderer);
    for (const root of [scene, hand.scene]) {
      root.traverse(({ material }) => { if (material?.envMap === env) material.envMap = fresh; });
    }
    env = fresh;
  });

  resize();
  // The train and the hand are first drawn in the middle of a game, where building their shaders held a picture for 70 ms.
  // Into the same target as the game, or the shaders built would be others than those it asks for.
  renderer.setRenderTarget(target);
  renderer.compile(scene, camera);
  renderer.compile(hand.scene, hand.camera);

  const place = [sky, ...city, station.group, train.group, stairDoors.group, birds.mesh];
  const trianglesOf = (object) => {
    let sum = 0;
    object.traverse((each) => {
      if (!each.isMesh) return;
      const { index, attributes } = each.geometry;
      sum += ((index?.count ?? attributes.position.count) / 3) * (each.isInstancedMesh ? each.count : 1);
    });
    return sum;
  };

  return {
    renderer,
    camera,
    scene,
    render,
    resize,
    knocks: () => figures.knocks.splice(0),
    // For the sound of a fight rendered offline, which needs the pieces' landings and no picture.
    follow(shown) {
      history.read(shown.fight);
      figures.update(shown, history);
      return figures.knocks.splice(0);
    },
    history,
    count: () => ({ place: Math.round(place.reduce((sum, each) => sum + trianglesOf(each), 0)) }),
    get scale() { return scaler.scale; },
    took(seconds) {
      if (scaler.took(seconds)) resize(width, height);
    },
  };
}
