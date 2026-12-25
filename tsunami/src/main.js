import { DirectionalLight, PCFShadowMap, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { uniform } from 'three/tsl';
import RAPIER from '@dimforge/rapier3d-compat';
import { createFlight } from './camera/flight.js';
import { createLayout } from './city/layout.js';
import { createCity } from './city/city.js';
import { createClock } from './event/clock.js';
import { createDamage } from './damage/damage.js';
import { createHangCheck } from './damage/hang-check.js';
import { createRubbish } from './damage/rubbish.js';
import { createRubbishCheck } from './damage/rubbish-check.js';
import { createStir } from './damage/stir.js';
import { GRID, groundHeight } from './ground/height.js';
import { createGround } from './ground/mesh.js';
import { createGroundMaterial } from './materials/ground-material.js';
import { loadLibrary } from './materials/library.js';
import { createPicture } from './picture/pipeline.js';
import { createScale } from './picture/scale.js';
import { AMBIENT, createSky } from './picture/sky.js';
import { createSound } from './sound/sound.js';
import { createBar } from './ui/bar.js';
import { bakeChop, bakeFoam, createSeaTiles } from './water/bake.js';
import { createCover } from './water/cover.js';
import { createDrawnCheck } from './water/drawn-check.js';
import { createWeatherCheck } from './materials/weather-check.js';
import { createShape } from './water/shape.js';
import { createSim } from './water/sim.js';
import { createSpray } from './water/spray.js';
import { createWaterSurface } from './water/surface.js';

const message = document.getElementById('message');
const say = async (text) => {
  message.textContent = text;
  await new Promise((done) => setTimeout(done, 0));
};

async function askCard() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('This page needs WebGPU: open it in a current Chrome or Edge with hardware acceleration switched on.');
  const wanted = { maxStorageBuffersPerShaderStage: 10, maxSampledTexturesPerShaderStage: 32, maxStorageTexturesPerShaderStage: 4, maxComputeInvocationsPerWorkgroup: 256 };
  const requiredLimits = {};
  for (const [name, value] of Object.entries(wanted)) requiredLimits[name] = Math.min(value, adapter.limits[name]);
  if (!adapter.features.has('float32-filterable')) throw new Error('This graphics card cannot smooth 32 bit textures, which the water needs: use a PC with a newer graphics card.');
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

  await say('Loading: sky and surfaces');
  const [, sky, library] = await Promise.all([RAPIER.init(), createSky('/textures/kloofendal_48d_partly_cloudy_puresky_2k.hdr'), loadLibrary()]);
  await say('Loading: filling the sea');
  const buildings = createLayout();
  const stir = createStir(renderer);
  const sim = createSim(renderer, buildings, stir);
  const { dress } = sim;

  const scene = new Scene();
  const camera = new PerspectiveCamera(58, 1, 0.1, 9000);
  scene.environment = sky.environment;
  scene.environmentIntensity = AMBIENT;
  scene.backgroundNode = sky.background;
  scene.fogNode = sky.fog;
  sky.sunNode = uniform(sky.sun);
  const light = new DirectionalLight(sky.sunColor, sky.sunLight);
  light.position.copy(sky.sun).multiplyScalar(300);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 900;
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.06;
  light.shadow.radius = 2;
  light.shadow.shadowNode = new CSMShadowNode(light, { cascades: 3, maxFar: 480, mode: 'practical', lightMargin: 120 });
  scene.add(light, light.target);

  const chop = bakeChop(renderer);
  const foam = bakeFoam(renderer);
  const sea = createSeaTiles(renderer);
  const shape = createShape({ dress, chop, sea });
  for (const mesh of createGround(createGroundMaterial(library, dress, chop))) scene.add(mesh);
  const city = await createCity({ scene, buildings, library, fields: { dress, chop }, sky, say });

  const picture = createPicture(renderer, scene, camera, 14.5 / (sky.skyLight + sky.sunLight * 0.75), sky.skyLight);
  const water = createWaterSurface({ shape, dress, chop, foam, sea, sky, environment: sky.environment, depthBefore: picture.depthBefore, camera });
  scene.add(water.mesh);
  const cover = createCover(renderer, { shape, dress, covered: picture.covered });
  const spray = createSpray(renderer, { sim, sky, environment: sky.environment, picture, chop });

  const rubbish = createRubbish(renderer, { sim, shape, buildings, scene });
  const damage = createDamage(RAPIER, { sim, city, buildings, rubbish, stir, spray, onBreak: (event) => sound.broke(event) });

  const drawn = createDrawnCheck(renderer, { shape, sim });
  const marksOn = createWeatherCheck(renderer, { dress, buildings });
  const hanging = createHangCheck({ scene, damage, sim });
  const rubbishOver = createRubbishCheck(renderer, { rubbish, shape, sim });

  const clock = createClock({
    mayStep: sim.copies.ready,
    onStep(time, steps) {
      damage.step(time, steps);
      sim.step(time, steps);
      spray.step(time, steps);
      sound.step(time, steps);
    },
    onRestart() {
      sim.restart();
      spray.restart();
      stir.restart();
      rubbish.restart();
      damage.restart();
      sound.restart();
    },
  });
  const sound = createSound({ waterAt: sim.waterAt, camera, clock });
  const world = { groundAt: groundHeight, waterAt: sim.waterAt, timeNow: () => clock.time };
  const flight = createFlight(camera, canvas, world);
  const scale = createScale(renderer, camera, picture);
  scale.fit();
  addEventListener('resize', scale.fit);
  flight.view('beach');

  await sim.leadIn((part) => { message.textContent = `Loading: filling the sea, ${Math.round(part * 100)} %`; });
  spray.restart();
  rubbish.restart();
  let pictures = 0;
  let shown = -1;
  const draw = () => {
    const { time } = clock;
    if (shown !== clock.steps) {
      sim.show(time);
      sea.update(time);
      shape.update(time);
      shown = clock.steps;
    }
    rubbish.show();
    water.update(time);
    city.update(camera, time);
    cover.look(camera);
    picture.render(pictures++);
  };
  const restart = () => {
    clock.restart();
    flight.restart();
    shown = -1;
  };
  const bar = createBar({ clock, view: flight.view, restart, sound });

  await say('Loading: building the picture');
  draw();
  await sim.settled();

  let last = null;
  let byHand = false;
  const loop = (now) => {
    const seconds = last === null ? 0 : Math.min(0.25, (now - last) / 1000);
    last = now;
    if (byHand) return;
    flight.update(seconds);
    clock.tick(seconds);
    draw();
    bar.update();
    sound.update();
    scale.note(seconds * 1000);
  };

  const runTo = async (goal, each = null, most = 20) => {
    clock.pause();
    while (clock.time < goal - 1e-6) {
      const done = clock.advance(Math.min(most, Math.round((goal - clock.time) * 60)));
      await sim.copies.wait(clock.steps);
      if (each?.(done / 60) === false) break;
    }
    draw();
  };

  window.__tsunami = {
    ready: true, renderer, scene, camera, sim, city, sound, buildings, damage, rubbish, spray: spray.mesh, runTo, restart, loaded: performance.now(),
    get time() { return clock.time; },
    pause: clock.pause, play: clock.play,
    view: flight.view, flight,
    // The same camera a second time, so that a check can watch the event from several viewpoints in one run.
    anotherFlight: (other, element) => createFlight(other, element, world),
    fly(amount) { camera.position.x += amount; },
    stats: () => ({ time: clock.time, paused: clock.paused, scale: scale.value, size: [canvas.width, canvas.height] }),
    covered: async () => new Float32Array(await renderer.getArrayBufferAsync(picture.covered))[0] > 0.5,
    fromWalls: async () => new Float32Array(await renderer.getArrayBufferAsync(spray.attributes.places)).subarray(spray.heldFrom * 4),
    drawn, hanging, rubbishOver, markSteps: () => marksOn((id) => damage.log.some((one) => one.id === id)), measure: sim.measure, roadDepth: sim.roadDepth,
    async buffers() {
      const { places, motions } = spray.attributes;
      const small = {};
      for (const [name, one] of Object.entries(rubbish.attributes)) small[name] = await renderer.getArrayBufferAsync(one);
      return { ...(await sim.buffers()), ...small, bodies: damage.bodies.dump(), pieces: city.pieces.dump(), bends: city.plants.bending.dump(), places: await renderer.getArrayBufferAsync(places), motions: await renderer.getArrayBufferAsync(motions) };
    },
    async byHand(steps = 0, pause = 0) {
      byHand = true;
      for (let i = 0; i < steps; i++) {
        await sim.copies.wait(clock.steps);
        clock.advance(1);
      }
      flight.update(0);
      draw();
      if (pause) await sim.settled();
    },
    grid: GRID, groundAt: groundHeight,
  };
  message.textContent = '';
  renderer.setAnimationLoop(loop);
  sound.load();
}

start().catch((error) => {
  console.error(error);
  message.textContent = error.message;
});
