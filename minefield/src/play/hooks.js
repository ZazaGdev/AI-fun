import { Vector3 } from 'three/webgpu';
import { SOIL, SQUARES } from '../field/layout.js';

// For the scripts that check and photograph the page, which must take each moment again step by step.
export function createHooks({ renderer, camera, view, stage, plates, scale, draw, restart, centreOf, squareUnder, hand, restarted }) {
  const squares = Array.from({ length: SQUARES }, (_, i) => i);
  const canvas = renderer.domElement;
  const finished = () => renderer.backend.device.queue.onSubmittedWorkDone();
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
    force: (numbers) => plates.force(numbers),
    screen(square, dx = 0, dz = 0, up = 0) {
      const [x, z] = centreOf(square);
      const at = new Vector3(x + dx, (stage.board.isOpen(square) ? SOIL + 0.004 : 0) + up, z + dz).project(camera);
      const box = canvas.getBoundingClientRect();
      return [box.left + ((at.x + 1) / 2) * box.width, box.top + ((1 - at.y) / 2) * box.height];
    },
    squareUnder,
    stats: () => ({ scale: scale.value, size: [canvas.width, canvas.height], zoom: view.zoom, triangles: renderer.info.render.triangles, calls: renderer.info.render.drawCalls }),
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
