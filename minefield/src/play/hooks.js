import { DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three/webgpu';
import { SOIL, SQUARES } from '../field/layout.js';
import { sunWorld } from '../picture/frame.js';
import { renderSound } from '../sound/render.js';
import { BELL, onDrum } from '../things/board-place.js';
import { placeOf } from '../things/mine-pose.js';
import { PLATE_MIDDLE, PLATE_OUT, PLATE_UP, restingSign } from '../things/sign-pose.js';

// A sheet towards the sun that only the shadow's camera sees, so that the whole field lies as in the shadow of a sod.
function shadeOver(scene, sun) {
  const sheet = new Mesh(new PlaneGeometry(14, 14), new MeshBasicNodeMaterial({ side: DoubleSide }));
  sheet.layers.set(1);
  sheet.castShadow = true;
  sheet.position.copy(sunWorld.value).multiplyScalar(3);
  sheet.lookAt(0, 0, 0);
  sun.light.shadow.camera.layers.enable(1);
  scene.add(sheet);
  return sheet;
}

// For the scripts that check and photograph the page, which must take each moment again step by step.
export function createHooks({ renderer, scene, sun, camera, view, stage, plates, sound, scale, draw, restart, centreOf, squareUnder, hand, restarted, drawn, thrown, air }) {
  const squares = Array.from({ length: SQUARES }, (_, i) => i);
  const canvas = renderer.domElement;
  let sheet = null;
  const finished = () => renderer.backend.device.queue.onSubmittedWorkDone();
  const inCanvas = (at) => {
    at.project(camera);
    return [((at.x + 1) / 2) * canvas.width, ((1 - at.y) / 2) * canvas.height];
  };
  const onPage = (at) => {
    const box = canvas.getBoundingClientRect();
    at.project(camera);
    return [box.left + ((at.x + 1) / 2) * box.width, box.top + ((1 - at.y) / 2) * box.height];
  };
  // Because three draws the scene once per animation frame: a second draw in the same one only repeats the grading.
  const newFrame = () => new Promise((done) => requestAnimationFrame(done));

  return {
    ready: true,
    state: () => ({
      seed: stage.board.seed,
      phase: stage.board.state,
      counter: stage.board.counter,
      seconds: stage.seconds,
      open: squares.filter((i) => stage.board.isOpen(i)),
      flagged: squares.filter((i) => stage.board.isFlagged(i)),
      hover: stage.hover,
      inAir: stage.inAir(),
      restartMs: restarted(),
      now: stage.now,
      rung: stage.rung,
      blasts: stage.blasts.map(({ square, at }) => [square, at]),
      thrown: thrown(),
    }),
    seed: (value) => restart(value),
    click(square, button = 0) {
      if (button === 2) stage.flag(square);
      else stage.open(square);
    },
    hand,
    async run(seconds, pictures = 1 / 60) {
      hand(true);
      for (let left = seconds; left > 1e-6; left -= pictures) {
        await newFrame();
        stage.pass(Math.min(pictures, left));
        view.update(Math.min(pictures, left));
        draw();
      }
      await finished();
    },
    // Taken in the same turn as the last draw, because the card's picture is gone once the page has yielded.
    async shoot(seconds, pictures = 1 / 60) {
      hand(true);
      for (let left = seconds; left > 1e-6; left -= pictures) {
        await newFrame();
        stage.pass(Math.min(pictures, left));
        view.update(Math.min(pictures, left));
        draw();
      }
      return canvas.toDataURL('image/png');
    },
    // Pictures at a standing moment, because the smoothing over time needs a number of them to come to rest.
    async still(count = 24) {
      hand(true);
      for (let i = 0; i < count; i++) {
        await newFrame();
        draw();
      }
      return canvas.toDataURL('image/png');
    },
    view: (where) => view.set(where),
    // An eye the game's own camera cannot take, for a still against the sun; only stills keep it, run() moves it back.
    eye(from, at) {
      view.set({ zoom: 0.9, target: at });
      camera.position.set(...from);
      camera.lookAt(...at);
      camera.updateMatrixWorld();
    },
    point: (square) => stage.point(square),
    air: (x, z) => air.probe(x, z),
    place: (square) => placeOf(stage.board.seed, square),
    airOnly: (count) => air.only(count),
    airDrawn: () => air.drawn(),
    force: (numbers) => plates.force(numbers),
    shade(on) {
      sheet ??= shadeOver(scene, sun);
      sheet.visible = on;
    },
    plate(square, points) {
      const position = new Vector3();
      const quaternion = new Quaternion();
      restingSign(stage.board.seed, square, position, quaternion);
      return points.map(([u, v]) => {
        const at = new Vector3(u, 0, 0).add(PLATE_MIDDLE).addScaledVector(PLATE_UP, v).addScaledVector(PLATE_OUT, 0.004);
        return inCanvas(at.applyQuaternion(quaternion).add(position));
      });
    },
    drum: (counter, window, points) => points.map(([x, y]) => inCanvas(new Vector3(...onDrum(counter, window, x, y)))),
    bell: () => onPage(new Vector3(BELL.pivot[0], BELL.pivot[1] - 0.12, BELL.pivot[2])),
    screen(square, dx = 0, dz = 0, up = 0) {
      const [x, z] = centreOf(square);
      return onPage(new Vector3(x + dx, (stage.board.isOpen(square) ? SOIL + 0.004 : 0) + up, z + dz));
    },
    squareUnder,
    sound: () => sound.report(),
    eyePlace: () => camera.position.toArray(),
    // As the page decodes it, because a decoder that kept the silence mp3 puts in front would make every blast late.
    onset(name) {
      const samples = sound.buffers.get(name).getChannelData(0);
      let top = 0;
      for (const v of samples) top = Math.max(top, Math.abs(v));
      return samples.findIndex((v) => Math.abs(v) > top / 10) / sound.buffers.get(name).sampleRate;
    },
    // From a tap on the way to the loudspeaker, because no script can hear the page; null before there is any sound.
    async loudness(milliseconds) {
      const tap = sound.tap();
      if (!tap) return null;
      const samples = new Float32Array(tap.fftSize);
      let peak = 0;
      for (const from = performance.now(); performance.now() - from < milliseconds;) {
        await new Promise((done) => setTimeout(done, 20));
        tap.getFloatTimeDomainData(samples);
        for (const v of samples) peak = Math.max(peak, Math.abs(v));
      }
      return peak;
    },
    async renderSound(options, keep = false) {
      const { left, right, ...counts } = await renderSound({ buffers: sound.buffers, seed: stage.board.seed, ...options });
      let peak = 0;
      let power = 0;
      for (let i = 0; i < left.length; i++) {
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
        power += left[i] ** 2 + right[i] ** 2;
      }
      const made = { ...counts, peak, rms: Math.sqrt(power / (2 * left.length)) };
      if (!keep) return made;
      const whole = new Int16Array(left.length * 2);
      for (let i = 0; i < left.length; i++) {
        whole[i * 2] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
        whole[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
      }
      const bytes = new Uint8Array(whole.buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { ...made, data: btoa(text) };
    },
    // `pictures` counts from the load, and the smoothing of edges goes round with it: two loads are alike only at the same place in a round.
    stats: () => ({ scale: scale.value, size: [canvas.width, canvas.height], zoom: view.zoom, triangles: renderer.info.render.triangles, calls: renderer.info.render.drawCalls, pictures: drawn() }),
    async frameTimes(count) {
      hand(true);
      const times = [];
      for (let i = 0; i < count; i++) {
        await newFrame();
        const from = performance.now();
        stage.pass(1 / 60);
        draw();
        await finished();
        times.push(performance.now() - from);
      }
      return times;
    },
  };
}
