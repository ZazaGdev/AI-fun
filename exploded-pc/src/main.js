import { PCFShadowMap, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { DynamicLighting } from 'three/addons/lighting/DynamicLighting.js';
import { assemble } from './build/assemble.js';
import { createOrbit } from './camera/orbit.js';
import { KEYS, viewAt } from './camera/views.js';
import { createMaterials } from './look/materials.js';
import { createScreens } from './look/screens.js';
import { createStudio } from './look/studio.js';
import { fanSpeed, eyeAt, fanAngle, RUN_SECONDS, shareAt } from './motion/run.js';
import { isTall, layout } from './motion/apart.js';
import { createPose } from './motion/pose.js';
import { partOf } from './build/parts.js';
import { createPicture } from './picture/pipeline.js';
import { createBar } from './ui/bar.js';
import { createLabels } from './ui/labels.js';

const MOST_PIXELS = 2560 * 1440;
const BLADES = 9;
// Nine blades show as turning the right way up to this many degrees a picture.
const SPIN = (9 * Math.PI) / 180;
// How much of the whole way a second takes when a view takes the PC apart or puts it back.
const GLIDE = 0.22;
const message = document.getElementById('message');

async function start() {
  if (!(await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }))) {
    throw new Error('This page needs WebGPU: open it in a current Chrome or Edge with hardware acceleration switched on.');
  }
  const renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  // One loop over the lights: written out light by light each shader is several times as long to compile.
  renderer.lighting = new DynamicLighting({ maxPointLights: 32 });
  await renderer.init();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  document.body.prepend(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(26, 1, 0.3, 300);
  const studio = createStudio(renderer, scene);
  const screens = await createScreens();
  const materials = createMaterials();
  const built = assemble(materials, screens);
  const { root, spinners, instances } = built;
  scene.add(root);
  const pose = createPose(built, studio, materials.glare);
  const orbit = createOrbit(camera, canvas);
  const { controls } = orbit;
  const labels = createLabels(camera);

  let share = 0;
  let goal = null;
  // The view the camera keeps to while the parts move under it, until it is dragged.
  let follow = 'closed';
  // Seconds into the run while the run has the camera, null while the hand has it.
  let playing = null;
  let running = false;
  let clock = 0;
  let paused = false;
  let byHand = false;
  let last = null;
  let shown = false;

  const look = (spot) => {
    camera.up.set(...(spot.up ?? [0, 1, 0]));
    camera.position.set(...spot.from);
    camera.fov = spot.fov;
    camera.updateProjectionMatrix();
    controls.target.set(...spot.to);
    camera.lookAt(controls.target);
  };
  const view = (target) => {
    running = false;
    playing = null;
    follow = typeof target === 'string' ? target : null;
    look(follow ? viewAt(follow, share, camera.aspect) : target);
  };

  const angles = spinners.map(() => 0);
  const turn = (seconds) => {
    clock += seconds;
    const frames = Math.min(1, seconds * 60);
    spinners.forEach(({ id, spinner }, i) => {
      angles[i] += SPIN * frames * fanSpeed(partOf(id), share);
      spinner.rotation.z = angles[i];
    });
  };
  const seek = (seconds) => {
    playing = Math.min(RUN_SECONDS, Math.max(0, seconds));
    clock = playing % RUN_SECONDS;
    share = shareAt(playing);
    goal = null;
    follow = null;
    look(eyeAt(playing, camera.aspect));
    spinners.forEach(({ id, spinner }, i) => {
      angles[i] = fanAngle(id, playing, SPIN, BLADES);
      spinner.rotation.z = angles[i];
    });
  };

  const fit = () => {
    if (!innerWidth || !innerHeight) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, Math.sqrt(MOST_PIXELS / (innerWidth * innerHeight))));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    layout.tall = isTall(camera.aspect);
    if (follow) look(viewAt(follow, share, camera.aspect));
    else if (playing !== null) look(eyeAt(playing, camera.aspect));
  };
  addEventListener('resize', fit);
  fit();

  const bar = createBar({
    canvas,
    views: KEYS,
    labels,
    share(value) {
      // The run leaves the camera without a view, and only a view gives the parts room as they come out.
      if (playing !== null) follow = 'closed';
      running = false;
      playing = null;
      goal = null;
      share = value;
      if (follow) look(viewAt(follow, share, camera.aspect));
    },
    view(name) {
      view(name);
      // These two names say how the PC should be, not only from where to look at it.
      if (name === 'apart') goal = 1;
      if (name === 'closed') goal = 0;
    },
    run() {
      running = !running;
      if (running) seek(playing === null || playing >= RUN_SECONDS ? 0 : playing);
    },
  });
  controls.addEventListener('start', () => {
    follow = null;
    running = false;
    playing = null;
  });

  const picture = createPicture(renderer, scene, camera);
  pose(share, clock);
  await picture.compile();

  const draw = () => {
    pose(share, clock);
    instances.sync(root);
    bar.update(share, running);
    labels.update(share);
    picture.render(clock);
    if (!shown) {
      shown = true;
      renderer.backend.device.queue.onSubmittedWorkDone().then(() => { message.textContent = ''; });
    }
  };
  renderer.setAnimationLoop((now) => {
    const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    if (byHand) return;
    if (running) {
      seek(playing + seconds);
      running = playing < RUN_SECONDS;
    } else if (!paused) {
      if (goal !== null) {
        share += Math.sign(goal - share) * Math.min(Math.abs(goal - share), GLIDE * seconds);
        if (share === goal) goal = null;
        if (follow) look(viewAt(follow, share, camera.aspect));
      }
      turn(seconds);
    }
    if (playing === null) orbit.update(share);
    draw();
  });

  window.__pc = {
    ready: true,
    loaded: Math.round(performance.now()),
    own: screens.own,
    renderer, scene, camera,
    pause() {
      paused = true;
      running = false;
    },
    view,
    apart(value) {
      running = false;
      playing = null;
      goal = null;
      share = Math.min(1, Math.max(0, value));
      if (follow) look(viewAt(follow, share, camera.aspect));
    },
    run(seconds) {
      running = false;
      seek(seconds);
    },
    // One picture drawn now, after `seconds` more of the fans' turning.
    async byHand(seconds = 0) {
      byHand = true;
      if (playing === null) turn(seconds);
      // A picture drawn twice within one frame of the browser would keep the passes of the first.
      await new Promise(requestAnimationFrame);
      draw();
      await renderer.backend.device.queue.onSubmittedWorkDone();
    },
    stats() {
      renderer.info.reset();
      draw();
      return { size: [canvas.width, canvas.height], calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles };
    },
    // The real loop again, for a reading of the frame rate.
    async pace(seconds) {
      byHand = false;
      paused = false;
      last = null;
      await new Promise(requestAnimationFrame);
      let count = 0;
      const from = performance.now();
      while (performance.now() - from < seconds * 1000) {
        await new Promise(requestAnimationFrame);
        count++;
      }
      return (count * 1000) / (performance.now() - from);
    },
  };
}

start().catch((error) => {
  console.error(error);
  message.textContent = error.message;
});
