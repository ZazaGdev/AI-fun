import { DirectionalLight, PCFShadowMap, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { pmremTexture, uniform, vec3 } from 'three/tsl';
import { createFlight } from './camera/flight.js';
import { boxOf, createWalls } from './camera/walls.js';
import { createCity } from './city/city.js';
import { createEjecta, thrownOf } from './city/ejecta.js';
import { createLayout } from './city/layout.js';
import { LAMP_SIZE, bakeLamps, lampList } from './city/lamps.js';
import { farHouses } from './city/far.js';
import { PROPS } from './city/props.js';
import { createCloud } from './cloud/cloud.js';
import { createShade } from './cloud/shade.js';
import { surfaceAt } from './blast/crater.js';
import { createStrike } from './blast/strike.js';
import { createClock } from './event/clock.js';
import { createFires } from './fires/fires.js';
import { HIT_AT } from './event/script.js';
import { createFall } from './fall/fall.js';
import { createCraterPatch } from './ground/crater-mesh.js';
import { createGround } from './ground/mesh.js';
import { loadDebris } from './materials/debris-map.js';
import { createDustMap } from './materials/dusted.js';
import { createEjectaMaterial } from './materials/earth.js';
import { createGroundMaterial } from './materials/ground-material.js';
import { createLampField } from './materials/lamplight.js';
import { loadLibrary } from './materials/library.js';
import { createPicture } from './picture/pipeline.js';
import { createScale } from './picture/scale.js';
import { AMBIENT, SUN_AZIMUTH, createSky } from './picture/sky.js';
import { bakeChop, createSeaTiles } from './sea/bake.js';
import { createSea } from './sea/sea.js';
import { createBar } from './ui/bar.js';

const message = document.getElementById('message');
const say = async (text) => {
  message.textContent = text;
  await new Promise((done) => setTimeout(done, 0));
};

const afloat = (places) => places.filter((p) => p.afloat !== undefined && p.kind in PROPS).map(({ kind, x, z, yaw }) => {
  const [wide, high, long] = PROPS[kind].size;
  return { x, z, yaw, wide, long, high: kind === 'rowboat' ? high * 0.7 : high * 0.45 };
});

async function askCard() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('This page needs WebGPU: open it in a current Chrome or Edge with hardware acceleration switched on.');
  const wanted = { maxStorageBuffersPerShaderStage: 10, maxSampledTexturesPerShaderStage: 32, maxStorageTexturesPerShaderStage: 4, maxComputeInvocationsPerWorkgroup: 256 };
  const requiredLimits = {};
  for (const [name, value] of Object.entries(wanted)) requiredLimits[name] = Math.min(value, adapter.limits[name]);
  return requiredLimits;
}

function createSun(scene, sky, shade) {
  const light = new DirectionalLight(sky.sunColor, sky.sunLight);
  // Set as the light's own colour node, so that every lit material takes the cloud's shadow without knowing of it.
  const { r, g, b } = sky.sunColor;
  light.colorNode = vec3(r, g, b).mul(sky.sunLight).mul(shade.sunAt());
  light.position.copy(sky.sun).multiplyScalar(500);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 1800;
  light.shadow.bias = -0.00012;
  light.shadow.normalBias = 0.09;
  light.shadow.radius = 2;
  // A wide margin, because at six degrees a tower throws its shadow from far outside the picture.
  light.shadow.shadowNode = new CSMShadowNode(light, { cascades: 3, maxFar: 700, mode: 'practical', lightMargin: 420 });
  scene.add(light, light.target);
  return light;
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
  await say('Loading: sky and surfaces');
  // Asked for beside the textures and waited for only when the town is built.
  const fallFile = fetch('./fall.bin').then((answer) => (answer.ok ? answer.arrayBuffer() : null)).catch(() => null);
  const [sky, library, debris] = await Promise.all([createSky('./textures/qwantani_sunset_puresky_2k.hdr'), loadLibrary(), loadDebris()]);
  mark('files');
  await say('Loading: laying out the town');
  const buildings = createLayout();

  const scene = new Scene();
  const camera = new PerspectiveCamera(58, 1, 0.1, 9000);
  scene.environment = sky.environment;
  scene.environmentIntensity = AMBIENT;
  scene.backgroundNode = sky.background;
  scene.fogNode = sky.fog;
  sky.sunNode = uniform(sky.sun);
  const shade = createShade(sky.sun);
  createSun(scene, sky, shade);
  scene.environmentNode = pmremTexture(sky.environment).mul(shade.skyAt());

  const chop = bakeChop(renderer);
  const dust = createDustMap();
  const strike = createStrike();
  const lamps = createLampField({ data: new Float32Array(LAMP_SIZE.width * LAMP_SIZE.height * 4), ...LAMP_SIZE }, strike, buildings);
  const fields = { chop, dust, lamps, strike };
  for (const mesh of createGround(createGroundMaterial(library, fields))) scene.add(mesh);
  const crater = createCraterPatch(createGroundMaterial(library, fields, { crater: true }));
  scene.add(crater);
  const ejecta = createEjecta(buildings, createEjectaMaterial(library, fields));
  scene.add(ejecta);
  mark('ground');
  const fall = createFall({ renderer, scene, camera, sky });
  const cloud = createCloud({ renderer, noise: fall.noise, sky, seen: fall.trail.seen, trail: fall.trail, shade, buildings, dust });
  // Before the town, because the card builds the cloud's programs while this thread writes the houses.
  cloud.warm();
  const city = await createCity({ scene, buildings, library, debris, fields, sky, say, renderer, fall: fallFile });
  mark('town');
  const sea = createSea({ tiles: createSeaTiles(renderer), chop, sky, strike, boats: afloat(city.places) });
  scene.add(sea.mesh);
  await say('Loading: lighting the lamps');
  const baking = performance.now();
  const lit = [...lampList(city.places, buildings), ...city.lights];
  const sunAt = { azimuth: SUN_AZIMUTH, elevation: sky.elevation };
  lamps.fill(bakeLamps(lit, [...buildings, ...city.blocks], { sun: sunAt }).data);
  marks.bake = Math.round(performance.now() - baking);
  const fires = createFires({ buildings, rubble: city.rubble.rubble, cars: city.cars, lamps, lit, sun: sunAt });
  mark('lamps');

  const picture = createPicture(renderer, scene, camera, 1, fall, cloud, strike, thrownOf(ejecta), fires);
  const walls = createWalls([...buildings.map(boxOf), ...farHouses().map((h) => ({ x0: h.x - h.w / 2, x1: h.x + h.w / 2, z0: h.z - h.d / 2, z1: h.z + h.d / 2, y0: h.y - 4, y1: h.y + h.floors * 3 + (h.flat ? 0 : h.w * 0.21) })), ...city.walls]);
  const world = { groundAt: (x, z) => Math.max(surfaceAt(x, z, clock.time - HIT_AT), city.rubble.liftAt(x, z, clock.time - HIT_AT)), walls };
  const flight = createFlight(camera, canvas, world);
  const scale = createScale(renderer, camera, picture);
  scale.fit();
  addEventListener('resize', scale.fit);
  flight.view('terrace');

  const clock = createClock({ onStep: (time) => cloud.advanceTo(time), onRestart: () => cloud.restart() });
  let pictures = 0;
  let shown = null;
  const setTo = (time) => {
    if (shown !== time) {
      sea.update(time);
      shown = time;
    }
    walls.strike(time >= HIT_AT);
    flight.follow(time);
    city.update(camera, time);
    fires.update(time);
    fall.update(time);
    cloud.update(time);
  };
  const draw = (time = clock.time) => {
    setTo(time);
    picture.render(pictures++, time);
  };
  const restart = () => {
    clock.restart();
    shown = null;
  };
  const bar = createBar({ clock, view: flight.view, restart });

  await say('Loading: building the picture');
  // Half a second of the strike is drawn once unseen, or its passes are built at the hit and the picture stands still there.
  const early = HIT_AT + 0.5;
  cloud.advanceTo(early);
  setTo(early);
  await picture.compile();
  draw(early);
  await renderer.backend.device.queue.onSubmittedWorkDone();
  restart();
  // A picture drawn twice within one frame of the browser would keep the passes of the first.
  await new Promise(requestAnimationFrame);
  draw();
  await renderer.backend.device.queue.onSubmittedWorkDone();
  mark('picture');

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
    scale.note(seconds * 1000);
  };

  window.__meteor = {
    ready: true, renderer, scene, camera, city, buildings, clock, flight, picture, sky, fall, cloud, fires, marks, loaded: Math.round(performance.now()),
    get time() { return clock.time; },
    pause: clock.pause,
    play() {
      byHand = false;
      clock.play();
    },
    pace: (value) => clock.setPace(value),
    restart,
    view: flight.view,
    async runTo(goal) {
      clock.pause();
      // In batches that wait for the card, or thousands of steps of the cloud queue up and it is taken for hung.
      while (clock.stepped < goal - 1e-6) {
        clock.advance(Math.min(30, Math.round((goal - clock.stepped) * 60)));
        await renderer.backend.device.queue.onSubmittedWorkDone();
      }
      draw();
      bar.update();
    },
    async byHand(steps = 0) {
      byHand = true;
      clock.advance(steps);
      // A picture drawn twice within one frame of the browser would keep the passes of the first.
      await new Promise(requestAnimationFrame);
      flight.update(0);
      draw();
      bar.update();
      await renderer.backend.device.queue.onSubmittedWorkDone();
    },
    async buffers() {
      const { steps, slice } = await cloud.probe();
      return { pieces: city.pieces.dump(), bends: city.plants.bending.dump(), fall: fall.dump(), cloud: { steps, slice }, street: await cloud.street.probe() };
    },
    stats: () => ({ sun: { elevation: sky.elevation * 180 / Math.PI, up: sky.up, haze: sky.rim }, time: clock.time, steps: clock.steps, pace: clock.pace, paused: clock.paused, scale: scale.value, size: [canvas.width, canvas.height], pieces: city.pieces.list.length, calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
  };
  message.textContent = '';
  renderer.setAnimationLoop(loop);
}

start().catch((error) => {
  console.error(error);
  message.textContent = error.message;
});
