import { DirectionalLight, Matrix4, PCFShadowMap, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { FOV, PITCH_DOWN, SPEED, headAt, walked } from './body/gait.js';
import { bare } from './body/materials.js';
import { createMuzzle } from './body/muzzle.js';
import { growPaws } from './body/grow.js';
import { STRANDS, createPaws } from './body/paws.js';
import { createShadowBear } from './body/shadow-bear.js';
import { furLook } from './fur/light.js';
import { setFrame, viewProj, viewProjBefore } from './picture/frame.js';
import { createPicture } from './picture/pipeline.js';
import { createScale } from './picture/scale.js';
import { AMBIENT, SUN_LIGHT, createSky } from './picture/sky.js';
import { createSun } from './picture/sun.js';
import { createGround } from './place/ground.js';
import { PERIOD } from './place/ground-height.js';
import { createMoss, growMoss } from './place/moss.js';
import { createScans } from './place/scans.js';
import { closeView } from './ui/views.js';

const STEP = 1 / 120;
const EXPOSURE = 2.1;

const message = document.getElementById('message');
const say = async (text) => {
  message.textContent = text;
  await new Promise((done) => setTimeout(done, 0));
};

async function askCard() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('This page needs WebGPU: open it in a current Chrome or Edge with hardware acceleration switched on.');
  const wanted = { maxStorageBuffersPerShaderStage: 10, maxSampledTexturesPerShaderStage: 32 };
  const requiredLimits = {};
  for (const [name, value] of Object.entries(wanted)) requiredLimits[name] = Math.min(value, adapter.limits[name]);
  return requiredLimits;
}

async function start() {
  const requiredLimits = await askCard();
  const renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true, requiredLimits });
  await renderer.init();
  const lost = renderer.onDeviceLost;
  renderer.onDeviceLost = (info) => {
    lost.call(renderer, info);
    renderer.setAnimationLoop(null);
    message.textContent = 'The graphics card stopped working for this page: reload it, and close other programs that use the card if it happens again.';
  };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  document.body.prepend(canvas);

  const marks = {};
  const mark = (name) => { marks[name] = Math.round(performance.now()); };
  const growing = growPaws(STRANDS);
  growing.catch(() => {});
  await say('Loading: the morning sky');
  const sky = await createSky('./textures/qwantani_morning_puresky_2k.hdr');
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.04, 400);
  camera.rotation.order = 'YXZ';
  scene.environment = sky.environment;
  scene.environmentIntensity = AMBIENT;
  scene.backgroundNode = sky.background;
  scene.fogNode = sky.fog;
  createSun(scene, sky);

  await say('Loading: the forest floor');
  const [ground, scans] = await Promise.all([createGround(), createScans()]);
  scene.add(ground, ...scans);
  mark('ground');
  await say('Loading: the moss');
  scene.add(...createMoss(growMoss()));
  mark('moss');
  const paws = await createPaws(say, growing);
  scene.add(...paws.meshes);
  const shadow = createShadowBear();
  scene.add(shadow.group);
  mark('paws');

  const near = new Scene();
  near.environment = sky.environment;
  near.environmentIntensity = AMBIENT;
  const lamp = new DirectionalLight(sky.sunColor, SUN_LIGHT * 0.55);
  lamp.position.copy(sky.sun);
  near.add(lamp);
  const muzzle = createMuzzle();
  near.add(...muzzle.meshes);
  mark('muzzle');

  const picture = createPicture(renderer, scene, camera, near, EXPOSURE);
  const scale = createScale(renderer, camera, picture);
  scale.fit();
  addEventListener('resize', scale.fit);

  let time = 0;
  let view = 'bear';
  let paused = false;
  const look = { yaw: 0, pitch: 0 };
  let offsetWas = 0;
  let drawn = false;
  const before = new Matrix4();
  const moved = new Matrix4();
  let pictures = 0;

  const draw = () => {
    const offset = Math.floor(walked(time) / PERIOD) * PERIOD;
    before.copy(viewProj.value);
    paws.update(time, offset);
    const head = headAt(time);
    head.z += offset;
    shadow.update(head, time);
    if (view === 'bear') {
      camera.fov = FOV;
      camera.position.set(head.x, head.y, head.z);
      camera.rotation.set(head.pitch + look.pitch, head.yaw + look.yaw, head.roll);
    } else {
      const { from, to, fov } = typeof view === 'string' ? closeView(view, paws.list[1], sky.sun) : view;
      camera.fov = fov;
      camera.position.fromArray(from);
      camera.lookAt(...to);
    }
    camera.updateProjectionMatrix();
    setFrame(camera, canvas.height);
    muzzle.update(camera, (head.pitch + PITCH_DOWN) * 0.05);
    picture.nose.value = view === 'bear' ? 1 : 0;
    const dz = offset - offsetWas;
    offsetWas = offset;
    if (drawn) {
      viewProjBefore.value.copy(before).multiply(moved.makeTranslation(0, 0, -dz));
      paws.shift(dz);
    } else {
      viewProjBefore.value.copy(viewProj.value);
      paws.settle();
      drawn = true;
    }
    picture.render(pictures++);
  };

  await say('Loading: building the picture');
  draw();
  await renderer.backend.device.queue.onSubmittedWorkDone();
  mark('picture');

  let last = null;
  let byHand = false;
  let owed = 0;
  const loop = (now) => {
    const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    if (byHand) return;
    if (!paused) {
      owed += seconds;
      const steps = Math.floor(owed / STEP);
      owed -= steps * STEP;
      time += steps * STEP;
    }
    draw();
    scale.note(seconds * 1000);
  };
  addEventListener('keydown', (event) => {
    if (event.code === 'Space') paused = !paused;
  });
  addEventListener('pointermove', (event) => {
    look.yaw = (0.5 - event.clientX / innerWidth) * 0.7;
    look.pitch = (0.5 - event.clientY / innerHeight) * 0.45;
  });

  const done = () => renderer.backend.device.queue.onSubmittedWorkDone();
  window.__bear = {
    ready: true, renderer, scene, camera, picture, paws, furLook, marks, loaded: Math.round(performance.now()),
    state: () => ({ phase: 'walk', time, walked: SPEED * time, paused, view }),
    pause: () => { paused = true; },
    play: () => { paused = false; byHand = false; },
    runTo(phase, seconds) {
      if (phase !== 'walk') throw new Error(`There is no phase called ${phase} yet: use runTo('walk', seconds).`);
      paused = true;
      time = Math.round(seconds / STEP) * STEP;
      drawn = false;
    },
    input({ yaw = 0, pitch = 0 }) {
      Object.assign(look, { yaw, pitch });
    },
    view(to) {
      view = to;
      drawn = false;
    },
    bare(on) {
      bare.value = on ? 1 : 0;
      paws.bareOnly(on);
    },
    async byHand(steps = 0) {
      byHand = true;
      time += steps * STEP;
      renderer._nodes.nodeFrame.update();
      draw();
      await done();
    },
    async speed(count = 120) {
      byHand = true;
      await done();
      const from = performance.now();
      for (let i = 0; i < count; i++) {
        time += 2 * STEP;
        renderer._nodes.nodeFrame.update();
        draw();
        if (i % 4 === 3) await done();
      }
      await done();
      return (performance.now() - from) / count;
    },
    stats: () => ({ size: [canvas.width, canvas.height], scale: scale.value, calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles, strands: paws.list.map((p) => p.fur.count()) }),
  };
  message.textContent = '';
  renderer.setAnimationLoop(loop);
}

start().catch((error) => {
  console.error(error);
  message.textContent = error.message;
});
