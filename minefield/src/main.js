import { PCFShadowMap, Raycaster, Scene, Vector2, WebGPURenderer } from 'three/webgpu';
import './ui/page.css';
import { createBladeMaterial, createStrips, createTaken } from './field/blades.js';
import { halves } from './field/strip.js';
import { fieldBlades, litter, meadowTiles, sodRoots, soilRootData, thatch } from './field/blade-data.js';
import { createFlora } from './field/flora.js';
import { createCrumbs, createHeapCrumbs, createSodCrumbs, createWallCrumbs } from './field/crumbs.js';
import { createDust } from './field/dust.js';
import { createEarth } from './blast/earth.js';
import { createAir } from './blast/air/air.js';
import { TRAILS } from './blast/air/grid.js';
import { createPlume } from './blast/plume.js';
import { createFlash } from './blast/flash.js';
import { drawShaken, shakeAt } from './blast/shake.js';
import { setRing } from './blast/ring.js';
import { createTwins } from './blast/twin.js';
import { createFalling } from './field/falling.js';
import { createGround } from './field/ground.js';
import { PER_SIDE, createSlotUnder, makeSlots } from './field/heaps.js';
import { PIT, centreOf } from './field/layout.js';
import { createPoses } from './field/sod-pose.js';
import { createSods, hovered } from './field/sods.js';
import { soilHeight } from './field/soil-height.js';
import { createSoil, setCraters, cratersDrawn } from './field/soil.js';
import { loadLibrary } from './materials/library.js';
import { FAR, createView } from './picture/camera.js';
import { clockBefore, clockNow, setFrame } from './picture/frame.js';
import { createPicture } from './picture/pipeline.js';
import { createScale, pictureTime } from './picture/scale.js';
import { AMBIENT, createSky } from './picture/sky.js';
import { createSun } from './picture/sun.js';
import { RINGS, pick } from './play/pick.js';
import { landingsOf, rowsOf } from './sound/rain.js';
import { createSound } from './sound/sound.js';
import { createStage } from './play/stage.js';
import { flightOf } from './play/motion.js';
import { createHooks } from './play/hooks.js';
import { createSignboard } from './things/board.js';
import { createPlates, signTexture } from './things/plates.js';
import { createFlags } from './things/flags.js';
import { createMines } from './things/mines.js';
import { createCover } from './ui/cover.js';
import { isKey } from './ui/keys.js';
import { createWords } from './ui/words.js';

const EXPOSURE = 4.1;
// Because the smoothing over time still holds what was drawn only to be built, and lets go of it in a few pictures.
const SETTLING = 8;
const cover = createCover();
const { say } = cover;
const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

async function askCard() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('This game needs WebGPU: open it in a current Chrome or Edge with hardware acceleration switched on.');
}

async function start() {
  await askCard();
  const renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  const lost = renderer.onDeviceLost;
  let gone = false;
  renderer.onDeviceLost = (info) => {
    gone = true;
    lost.call(renderer, info);
    renderer.setAnimationLoop(null);
    cover.fail('The graphics card stopped working for this page: reload it, and close other programs that use the card if it happens again.');
  };
  // Counted over one whole picture, because the animation loop would zero the counts before a script reads them.
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;

  await say('Loading: sky and soil');
  const [sky, library] = await Promise.all([createSky(), loadLibrary()]);
  const scene = new Scene();
  scene.environment = sky.environment;
  scene.environmentIntensity = AMBIENT;
  scene.backgroundNode = sky.background;
  const sun = createSun(scene, sky);

  await say('Loading: the turf');
  const slots = makeSlots();
  const poses = createPoses();
  const taken = createTaken(2 * PER_SIDE);
  scene.add(createSods(library, poses).mesh);
  const soil = await createSoil(library, poses, (part) => say(`Loading: the soil, ${Math.round(part * 100)} %`));
  scene.add(soil.mesh, ...createCrumbs(poses, library), createSodCrumbs(poses), createWallCrumbs(PIT + 0.012), ...createGround(library, sky));

  await say('Loading: the grass');
  const field = createBladeMaterial({ kind: 'sod', poses, least: 0.75 });
  const roots = createBladeMaterial({ kind: 'sod', poses, least: 0.3, shading: 'root' });
  const torn = createBladeMaterial({ kind: 'soil', poses, least: 0.4, shading: 'root' });
  const meadow = createBladeMaterial({ kind: 'meadow', poses, taken, sky });
  const [casting, bare] = halves(fieldBlades());
  scene.add(createStrips(casting, 3, field), createStrips(bare, 3, field, { casts: false }), createStrips(thatch(), 3, roots, { casts: false }), createStrips(sodRoots(), 4, roots), createStrips(soilRootData(soilHeight), 4, torn, { casts: false }));
  const under = createSlotUnder(slots);
  scene.add(createHeapCrumbs(slots, taken));
  for (const tile of meadowTiles(under)) scene.add(createStrips(tile.data, tile.pieces, meadow, tile));
  scene.add(createStrips(litter(under), 3, meadow, { casts: false }), ...createFlora(under, taken));

  // At least 1, because a page loaded in a folded frame would give the camera a shape that is no number.
  const view = createView(Math.max(1, innerWidth), Math.max(1, innerHeight));
  const { camera } = view;
  await say('Loading: the signs and flags');
  const signs = signTexture();
  const plates = createPlates(scene, library, signs);
  const signboard = createSignboard(scene, library, signs);
  const flags = createFlags(scene, library);
  const mines = createMines(scene, library);
  const stage = createStage({ slots, seed: freshSeed() });
  const picture = createPicture(renderer, scene, camera, EXPOSURE);
  const falling = createFalling(library);
  scene.add(falling.mesh);
  const earth = createEarth(library, soil.heightAt);
  scene.add(...earth.meshes);
  const air = createAir(renderer, picture, (slot) => earth.bigClods(slot, TRAILS));
  const plume = createPlume(picture);
  const flash = createFlash(picture);
  scene.add(...flash.lights);
  const dust = createDust(picture);
  const twins = createTwins(scene, air.shade);
  const scale = createScale(renderer, camera, picture);
  scale.fit();
  addEventListener('resize', scale.fit);
  document.body.prepend(canvas);
  const words = createWords();
  const sound = createSound({ camera, landings: (index) => landingsOf(rowsOf(earth), index) });

  let pictures = 0;
  let before = 0;
  let restartFrom = null;
  let restartMs = null;
  const draw = () => {
    poses.keep();
    stage.write(poses.array);
    poses.changed();
    stage.taken(taken.attribute.array);
    taken.attribute.needsUpdate = true;
    clockBefore.value = before;
    clockNow.value = stage.now;
    before = stage.now;
    hovered.value = stage.board.state === 'fresh' || stage.board.state === 'playing' ? stage.hover : -1;
    flags.update(stage, poses.array);
    plates.update(stage);
    mines.update(stage);
    signboard.update(stage);
    falling.update(stage);
    setCraters(stage.blasts, stage.now);
    setRing(stage.blasts, stage.now);
    twins.set(cratersDrawn() > 0);
    earth.update(stage, camera.position);
    air.update(stage);
    plume.update(stage);
    flash.update(stage);
    dust.update(stage);
    words.update(stage);
    sound.update(stage);
    sun.follow(view.target, view.distance);
    picture.focus.value = camera.position.distanceTo(view.target);
    const shake = shakeAt(stage.blasts, stage.now, { target: view.target, zoom: view.zoom, farShare: view.distance / FAR.distance });
    drawShaken(camera, shake, () => {
      setFrame(camera, Math.round(canvas.height * scale.value));
      renderer.info.reset();
      picture.render(pictures++);
    });
    if (restartFrom !== null) {
      const from = restartFrom;
      restartFrom = null;
      renderer.backend.device.queue.onSubmittedWorkDone().then(() => (restartMs = performance.now() - from));
    }
  };

  const ray = new Raycaster();
  const mouse = new Vector2();
  let pointer = null;
  const rayAt = (x, y) => {
    const box = canvas.getBoundingClientRect();
    mouse.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
    ray.setFromCamera(mouse, camera);
    return ray.ray;
  };
  const squareUnder = (x, y) => {
    const { origin, direction } = rayAt(x, y);
    return pick(origin.toArray(), direction.toArray(), stage.board);
  };
  let pressed = -1;
  // Nothing is drawn here: three draws the scene once an animation frame, so a picture from inside the key's handler
  // would only repeat the last one, and the time until the next full picture is what the player waits.
  const restart = (seed = freshSeed()) => {
    restartFrom = performance.now();
    stage.restart(seed);
    pressed = -1;
    restartMs = null;
  };

  const again = () => {
    restart();
    stage.ring();
  };

  canvas.addEventListener('pointermove', (event) => (pointer = [event.clientX, event.clientY]));
  canvas.addEventListener('pointerleave', () => (pointer = null));
  // Mouse events and not pointer events, because those say nothing of a second button while the first is down.
  canvas.addEventListener('mousedown', (event) => {
    pointer = [event.clientX, event.clientY];
    words.touch();
    const square = squareUnder(...pointer);
    stage.point(square);
    if (event.button === 2 && square >= 0) stage.flag(square);
    if (event.button === 0) pressed = square;
  });
  addEventListener('mouseup', (event) => {
    if (event.button !== 0) return;
    const square = squareUnder(event.clientX, event.clientY);
    const same = square === pressed;
    pressed = -1;
    if (same && square === RINGS) again();
    if (same && square >= 0) stage.open(square);
  });
  addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const { origin, direction } = rayAt(event.clientX, event.clientY);
    const anchor = direction.y < -0.02 ? origin.clone().addScaledVector(direction, -origin.y / direction.y) : null;
    view.wheel(Math.sign(event.deltaY) * Math.min(1, Math.abs(event.deltaY) / 100), anchor);
  }, { passive: false });
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isKey(event, 'r')) again();
    if (isKey(event, 'm') && !event.repeat) sound.toggle();
  });

  let last = null;
  let byHand = false;
  const loop = (time) => {
    const { real, seconds } = pictureTime(last, time);
    last = time;
    if (byHand || document.hidden || !innerWidth || !innerHeight) return;
    if (pointer) stage.point(squareUnder(...pointer));
    else stage.point(-1);
    canvas.style.cursor = stage.hover === RINGS ? 'pointer' : '';
    stage.pass(seconds);
    view.update(seconds);
    draw();
    scale.note(real);
  };
  addEventListener('visibilitychange', () => (last = null));

  await say('Loading: the picture');
  // Two pictures, each in its own animation frame: three draws the scene once a frame.
  const nextFrame = () => new Promise((done) => requestAnimationFrame(done));
  const showAll = () => {
    flags.warm();
    plates.warm();
    mines.warm();
    falling.warm(flightOf(1, 40, 0, slots[0], 0));
    plume.warm();
    flash.warm();
    dust.warm();
    earth.warm();
    air.warm();
    twins.warm();
  };
  showAll();
  await picture.compile();
  performance.mark('Loading: compiled');
  draw();
  await renderer.backend.device.queue.onSubmittedWorkDone();
  performance.mark('Loading: first picture');
  await nextFrame();
  showAll();
  picture.render(pictures++);
  await renderer.backend.device.queue.onSubmittedWorkDone();
  performance.mark('Loading: warm picture');
  for (let i = 0; i < SETTLING; i++) {
    await nextFrame();
    draw();
  }
  await renderer.backend.device.queue.onSubmittedWorkDone();
  if (gone) return;
  words.show();
  sound.load();
  // Because on a website no address may hand the game to a script, and its build is made with --mode site.
  const checked = import.meta.env.MODE !== 'site' && location.hash.includes('check');
  // Without the fade for the scripts, because they photograph the page as soon as it is ready.
  cover.lift({ atOnce: checked });
  if (checked) {
    window.__minefield = createHooks({
      renderer, scene, sun, camera, view, stage, plates, sound, scale, draw, restart, centreOf, squareUnder, air,
      hand: (on) => (byHand = on),
      thrown: () => ({ craters: cratersDrawn(), pieces: earth.drawn(), clouds: [plume.drawn(), air.drawn(), flash.drawn()].filter(Boolean).length }),
      restarted: () => restartMs,
      drawn: () => pictures,
    });
  }
  renderer.setAnimationLoop(loop);
}

start().catch((error) => {
  console.error(error);
  cover.fail(error.message);
});
