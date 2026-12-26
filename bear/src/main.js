import { DirectionalLight, Matrix4, PCFShadowMap, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { FOV, PITCH_DOWN, walked } from './body/gait.js';
import { bare } from './body/materials.js';
import { createMuzzle } from './body/muzzle.js';
import { growPaws } from './body/grow.js';
import { STRANDS, createPaws } from './body/paws.js';
import { createShadowBear } from './body/shadow-bear.js';
import { fillFur, furLook } from './fur/light.js';
import { setFrame, viewProj, viewProjBefore } from './picture/frame.js';
import { lids, mist, mistAge } from './picture/lids.js';
import { createPicture } from './picture/pipeline.js';
import { dropsLeft } from './picture/drops.js';
import { createScale, createTicks } from './picture/scale.js';
import { AMBIENT, SUN_LIGHT, createSky } from './picture/sky.js';
import { createShafts } from './picture/shafts.js';
import { createSun } from './picture/sun.js';
import { createEvening } from './picture/evening.js';
import { furrows } from './place/ground.js';
import { InsideHemisphere, insideEnvironment, insideShare, insideTune } from './place/inside-light.js';
import { growCave } from './place/cave-rock.js';
import { createPlace } from './place/place.js';
import { createClock } from './play/clock.js';
import { createSchool } from './fish/school.js';
import { SPLASH } from './fish/splash.js';
import { createChomp } from './play/catch.js';
import { Vector3 } from 'three/webgpu';
import { dayToWorld } from './fish/space.js';
import { rayOf, viewOf } from './play/view.js';
import { createHud } from './ui/hud.js';
import { EXPOSURE, poseAt } from './play/pose.js';
import { createKeys } from './ui/keys.js';
import { createLook } from './ui/look.js';
import { createSound } from './sound/sound.js';
import { closeView } from './ui/views.js';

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
  const caving = growCave();
  caving.catch(() => {});
  await say('Loading: the morning sky');
  const sky = await createSky('./textures/qwantani_morning_puresky_2k.hdr');
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.04, 400);
  camera.rotation.order = 'YXZ';
  scene.environmentNode = insideEnvironment(sky.environment);
  scene.environmentIntensity = AMBIENT;
  scene.backgroundNode = sky.background;
  scene.fogNode = sky.fog;
  const sun = createSun(scene, sky);
  // The sky's cool light under the crowns, which the baked shade would otherwise leave black.
  const hemisphere = new InsideHemisphere(0x9dbcec, 0x5a4c38, 3.6);
  scene.add(hemisphere);

  await say('Loading: the cave and the forest');
  const place = await createPlace(mark, caving, sky.sunColor);
  scene.add(...place.meshes);
  const paws = await createPaws(say, growing);
  scene.add(...paws.meshes);
  const shadow = createShadowBear();
  scene.add(shadow.group);
  mark('paws');

  const near = new Scene();
  near.environment = sky.environment;
  const lamp = new DirectionalLight(sky.sunColor, SUN_LIGHT * 0.55);
  lamp.position.copy(sky.sun);
  near.add(lamp);
  const muzzle = createMuzzle();
  near.add(...muzzle.meshes);
  mark('muzzle');

  const school = createSchool(sky.sunColor);
  school.warm(true);
  scene.add(...school.meshes);

  const shafts = createShafts(renderer, sky.sun, sky.sunColor);
  const picture = createPicture(renderer, scene, camera, near, EXPOSURE, shafts);
  const evening = createEvening({ sky, scene, sun: sun.light, lamp, hemisphere, shafts });
  const scale = createScale(renderer, camera, picture);
  scale.fit();
  addEventListener('resize', scale.fit);

  const chomp = createChomp({
    onEffect(effect) {
      if (effect.type === 'clear') picture?.drops.clear();
      else if (effect.type === 'eye') picture.drops.spawn(effect, camera.aspect);
      else school.splash({ ...effect, type: SPLASH[effect.type] });
    },
  });
  const clock = createClock(1, {
    hazards: false,
    endless: true,
    aim: (state, look, point) => rayOf(seen ?? viewOf(poseAt(state), look), point ?? mouse.pointer, innerWidth / innerHeight),
    onStep(events, state, day, look) {
      school.note(events, state, day);
      chomp.note(events, state, day, look);
      sound.step(events, state, look);
    },
  });
  const sound = createSound({ clock });
  const hud = createHud();
  let view = 'bear';
  const mouse = createLook();
  const keys = createKeys(clock, mouse, sound);
  const { look } = mouse;
  let seen = null;
  let drawn = false;
  const before = new Matrix4();
  let pictures = 0;

  const draw = () => {
    before.copy(viewProj.value);
    const { state } = clock.day;
    const pose = poseAt(state);
    const { head } = pose;
    pose.furrows.forEach((f, i) => furrows[i].value.set(f.x, f.far, f.near, f.strength));
    const made = chomp.frame(state, pose, look);
    paws.update(made.paws, pose.walkTime, state.time, pose.way);
    evening.set(pose.evening, pose.night, pose.homeward);
    paws.wet(made.wet);
    fillFur(Math.max(made.fill ?? 0, pose.fill ?? 0));
    muzzle.wet(made.wet);
    shadow.group.visible = pose.shadowBear;
    shadow.update(head, pose.walkTime ?? 0);
    const own = view === 'bear';
    if (own) {
      const eye = made.view;
      camera.fov = eye.fov;
      camera.position.set(eye.x, eye.y, eye.z);
      camera.rotation.set(eye.pitch, eye.yaw, eye.roll);
    } else {
      const { from, to, fov } = typeof view === 'string' ? closeView(view, paws.list[1], sky.sun, school.poses()) : view;
      camera.fov = fov;
      camera.position.fromArray(from);
      camera.lookAt(...to);
    }
    camera.updateProjectionMatrix();
    school.hold(made.held ? [made.held] : []);
    school.update(state, camera.position, made.drawn);
    picture.effects({ blur: own ? made.blur : 0, wet: picture.drops.update(state.time, dropsLeft(state)) && own, snort: made.snort, snortAge: made.snortAge });
    seen = own ? made.view : null;
    hud.show(state, own ? rayOf(made.view, mouse.pointer, innerWidth / innerHeight) : null, mouse.pointer);
    setFrame(camera, canvas.height, pictures);
    picture.exposed.value = pose.exposure;
    // The muzzle is lit apart from the scene, so the rock has to be told to it.
    const share = insideShare([head.x, head.y, head.z], [0, 0.5, pose.homeward ? 1 : -1]);
    near.environmentIntensity = AMBIENT * share.sky * evening.light.sky;
    lamp.intensity = SUN_LIGHT * 0.55 * (1 - share.inside * 0.88) * evening.light.sun;
    // Small enough that the snout sits at the ledge where it did when the walk looked less far down.
    muzzle.update(camera, (head.pitch + PITCH_DOWN) * 0.0375 + made.nod, made.jaws);
    picture.nose.value = own ? 1 : 0;
    picture.rest(own && (pose.focus.strength > 0 || pose.lids > 0 || pose.breath > 0));
    picture.focus.set(pose.focus);
    lids.value = pose.lids;
    mist.value = pose.breath;
    mistAge.value = pose.breathAge;
    keys.hint(pose.hint);
    sound.update(state, pose);
    place.update(camera.position, head.s, own && pose.walkTime !== null ? 1 : 0, state.time, { ...pose, paws: made.paws });
    shafts.update(camera, pictures);
    sun.renew(pictures, !drawn);
    if (!drawn) {
      paws.settle();
      viewProjBefore.value.copy(viewProj.value);
      drawn = true;
    } else viewProjBefore.value.copy(before);
    picture.render(pictures++);
  };

  await say('Loading: building the picture');
  const still = [...paws.meshes, ...place.moss, ...muzzle.meshes, ...school.meshes];
  paws.wet(1);
  await picture.compile(renderer);
  mark('compiled');
  draw();
  // The first picture cleared them: shown once more, so that the shadow maps build their shaders too.
  school.warm(true);
  paws.wet(1);
  // Counted on by hand, because three draws each pass only once for a count and the loop is not running yet.
  const again = () => {
    renderer._nodes.nodeFrame.update();
    sun.renew(pictures, true);
    picture.render(pictures++);
  };
  again();
  await renderer.backend.device.queue.onSubmittedWorkDone();
  school.warm(false);
  mark('first');
  await shafts.draw(scene, still);
  mark('sun');
  // The walk has its own pipeline, which would otherwise be built in the middle of the first step.
  picture.rest(false);
  again();
  picture.effects({ blur: 0, wet: true, snort: 0, snortAge: 0 });
  again();
  drawn = false;
  draw();
  await renderer.backend.device.queue.onSubmittedWorkDone();
  mark('picture');

  const tick = createTicks();
  let byHand = false;
  const loop = (now) => {
    const { ms, seconds } = tick(now);
    if (byHand) return;
    clock.pass(seconds, look);
    // In the sunset too, or the first move of the mouse would throw the head to the side.
    mouse.step(seconds, ['fishing', 'sunset'].includes(clock.day.state.phase));
    draw();
    scale.note(ms);
  };

  const done = () => renderer.backend.device.queue.onSubmittedWorkDone();
  const picturesByHand = () => {
    renderer._nodes.nodeFrame.update();
    draw();
  };
  window.__bear = {
    ready: true, sound, renderer, scene, camera, picture, paws, place, shafts, school, furLook, insideTune, marks, loaded: Math.round(performance.now()),
    state: () => ({ ...clock.day.state, look: { ...look }, aim: rayOf(seen ?? viewOf(poseAt(clock.day.state), look), mouse.pointer, innerWidth / innerHeight), walked: walked(poseAt(clock.day.state).walkTime ?? 0, poseAt(clock.day.state).way), paused: clock.paused, view }),
    pause: () => { clock.paused = true; },
    play: () => { clock.paused = false; byHand = false; },
    runTo(phase, seconds) {
      clock.runTo(phase, seconds);
      seen = null;
      drawn = false;
    },
    input({ yaw = 0, pitch = 0, point, chomp: press = false }) {
      mouse.point(point ?? { x: 0, y: 0 });
      if (point) mouse.settle();
      else mouse.set(yaw, pitch);
      if (press) clock.press({ ...mouse.pointer });
    },
    onScreen(place) {
      const at = new Vector3(...dayToWorld(place)).project(camera);
      return at.z < 1 && at.z > -1 ? { x: at.x, y: at.y } : null;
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
      clock.steps(steps, look);
      picturesByHand();
      await done();
    },
    async speed(count = 120) {
      byHand = true;
      await done();
      const from = performance.now();
      for (let i = 0; i < count; i++) {
        clock.steps(2, look);
        picturesByHand();
        if (i % 4 === 3) await done();
      }
      await done();
      return (performance.now() - from) / count;
    },
    stats: () => ({ size: [canvas.width, canvas.height], scale: scale.value, calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles, strands: paws.list.map((p) => p.fur.count()) }),
  };
  // So that a later part of the day can be looked at without fishing for it first: ?from=sunset.
  const from = new URLSearchParams(location.search).get('from');
  if (from) {
    window.__bear.runTo(from);
    clock.paused = false;
  }
  message.textContent = '';
  renderer.setAnimationLoop(loop);
  sound.load();
}

start().catch((error) => {
  console.error(error);
  message.textContent = error.message;
});
