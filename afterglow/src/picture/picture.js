import { DepthTexture, HalfFloatType, NoToneMapping, PCFShadowMap, PerspectiveCamera, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { PLAYER, SEED } from '../sim/feel.js';
import { createFight } from '../sim/fight.js';
import { viewBasis } from '../sim/geometry.js';
import { FIRST_TRAIN } from '../sim/levels/first-train.js';
import { createOcclusion } from './ao.js';
import { createFinish } from './finish.js';
import { createGuns } from './guns.js';
import { createHand } from './hand.js';
import { createMaterials } from './materials.js';
import { LIBRARY } from './library/place.js';
import { createPlace } from './place.js';
import { prime } from './prime.js';
import { createScaler } from './scaler.js';
import { createEnvironment } from './sky.js';
import { STATION } from './station/place.js';
import { createTrails } from './trails.js';
import { warningsOf } from './warnings.js';

const FOV = 68;
const PLACES = { train: STATION, stacks: LIBRARY };

export function createPicture(canvas, first = FIRST_TRAIN) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = NoToneMapping;
  renderer.info.autoReset = false;

  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.1, 500);
  camera.rotation.order = 'YXZ';

  let env = createEnvironment(renderer);
  const materials = createMaterials(env);
  const guns = createGuns(env);
  const trails = createTrails();
  const hand = createHand(guns.shapes, env);

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1) });
  const occlusion = createOcclusion();
  const finish = createFinish();
  const scaler = createScaler();
  const drawn = new Vector2();
  const places = new Map();
  const builds = {};
  let place = null;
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

  function enter(next) {
    if (next === place) return;
    place = next;
    place.scene.add(...guns.meshes, trails.group);
  }

  function build(level) {
    let made = places.get(level);
    if (made) return made;
    const from = performance.now();
    made = createPlace(level, PLACES[level.turn.kind], materials, env);
    places.set(level, made);
    warm(made);
    builds[level.name] = performance.now() - from;
    return made;
  }

  // Everything it can ever show is drawn once, unseen, or what is first seen holds a picture while its shaders are built.
  function warm(made) {
    const back = place;
    const fight = createFight(made.level, SEED);
    const start = { fight, time: fight.time, x: fight.player.x, z: fight.player.z, yaw: 0, pitch: 0, bots: [], guns: [] };
    draw(made, start, { armed: true });
    prime([made.scene, hand.scene], () => draw(made, start, { armed: true, still: true }));
    renderer.getContext().readPixels(0, 0, 1, 1, renderer.getContext().RGBA, renderer.getContext().UNSIGNED_BYTE, new Uint8Array(4));
    if (back) enter(back);
  }

  // `still`, because an update would hide again what `prime` has just shown.
  function draw(at, shown, { cold = 0, armed = true, warn = false, still = false } = {}) {
    enter(at);
    const { fight, time } = shown;
    const { history } = at;
    const eye = [shown.x, shown.eye ?? PLAYER.eye, shown.z];
    const fov = shown.fov ?? FOV;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(...eye);
    camera.rotation.set(shown.pitch, shown.yaw, 0);
    camera.updateMatrixWorld();

    let holding = still;
    if (!still) {
      history.read(fight);
      const point = (2 * Math.tan((fov * Math.PI) / 360)) / drawn.y;
      at.set.update(shown, history);
      guns.update(shown, history, at.figures.update(shown, history));
      trails.update(history, time, eye, point);
      at.marks.update(shown, history);
      holding = armed && hand.update(shown, history, camera, at.level, at.hour);
    }

    renderer.info.reset();
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(at.scene, camera);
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
    finish.uniforms.uRounds.value = armed && cold === 0 ? hand.rounds(fight.player) : -1;
    finish.render(renderer, target.texture);
  }

  // What was drawn into a texture is lost with the card, and three makes only its own textures again.
  canvas.addEventListener('webglcontextrestored', () => {
    const fresh = createEnvironment(renderer);
    const renew = (material) => { if (material?.envMap === env) material.envMap = fresh; };
    Object.values(materials).forEach(renew);
    for (const root of [...[...places.values()].map((each) => each.scene), hand.scene]) root.traverse(({ material }) => renew(material));
    env = fresh;
    for (const each of places.values()) warm(each);
  });

  resize();
  build(first);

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
    builds,
    build,
    built: (level) => places.has(level),
    drawn: (level, name) => places.get(level)?.scene.getObjectByName(name)?.count ?? 0,
    render: (shown, view) => draw(build(shown.fight.level), shown, view),
    resize,
    knocks: () => place.figures.knocks.splice(0),
    // For the sound of a fight rendered offline, which needs the pieces' landings and no picture.
    follow(shown) {
      const at = build(shown.fight.level);
      at.history.read(shown.fight);
      at.figures.update(shown, at.history);
      return at.figures.knocks.splice(0);
    },
    count: () => ({ place: Math.round(place.standing.reduce((sum, each) => sum + trianglesOf(each), 0)) }),
    get scale() { return scaler.scale; },
    took(seconds) {
      if (scaler.took(seconds)) resize(width, height);
    },
  };
}
