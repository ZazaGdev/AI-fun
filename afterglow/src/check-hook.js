import { OrthographicCamera, WebGLRenderTarget } from 'three';
import { createFight } from './sim/fight.js';
import { FIRST_TRAIN } from './sim/levels/first-train.js';
import { setLines, setPoints } from './picture/lighting.js';
import { shownOfScene } from './picture/scenes.js';

export function createCheckHook({ game, picture, sound, input, restarted }) {
  let fed = null;
  let held = false;
  let ear = null;

  const heard = () => {
    if (!sound.context) return { peak: 0, now: 0 };
    if (!ear) {
      ear = sound.context.createAnalyser();
      ear.fftSize = 8192;
      sound.master.connect(ear);
    }
    const samples = new Float32Array(ear.fftSize);
    ear.getFloatTimeDomainData(samples);
    const loudest = (some) => some.reduce((most, one) => Math.max(most, Math.abs(one)), 0);
    return { peak: loudest(samples), now: loudest(samples.subarray(-512)) };
  };

  const hook = {
    held: () => held,
    script: () => (fed ? (step) => fed[Math.min(step, fed.length - 1)] : null),
  };

  const stage = (scene, options) => {
    held = true;
    document.body.dataset.mode = scene.mode ?? 'playing';
    picture.render(shownOfScene(scene), options);
  };

  window.__afterglow = {
    state() {
      const { fight, first, replay } = { fight: game.fight, first: game.first, replay: game.replay };
      return {
        mode: game.mode,
        steps: fight.steps,
        time: fight.time,
        player: { x: first.player.x, z: first.player.z, yaw: first.player.yaw },
        shots: fight.events.filter((event) => event.type === 'shot' && event.by === 'player').length,
        locked: input.locked,
        audio: sound.context?.state ?? 'none',
        soundOn: sound.on,
        voices: sound.voices,
        heard: heard(),
        restartMs: restarted()?.pictured ?? null,
        score: game.score,
        replayClock: replay?.clock ?? null,
        recorded: game.record.length,
        scale: picture.scale,
      };
    },
    events: (which) => JSON.stringify(which === 'first' ? game.first.events : game.replay?.fight.events),
    play(inputs) {
      fed = inputs;
      game.restart();
      game.begin();
    },
    stopFeeding() { fed = null; },
    hold(value) { held = value; },
    stage,
    moment(inputs, step, view = {}) {
      held = true;
      const fight = createFight(FIRST_TRAIN);
      for (let i = 0; i < step && i < inputs.length; i++) fight.step(inputs[i]);
      const last = inputs[Math.min(step, inputs.length) - 1] ?? { yaw: 0, pitch: 0 };
      const shown = { fight, time: fight.time, x: fight.player.x, z: fight.player.z, yaw: last.yaw, pitch: last.pitch, bots: fight.bots.map(({ x, z }) => ({ x, z })), ...view };
      document.body.dataset.mode = view.mode ?? 'playing';
      picture.render(shown, { cold: view.cold ?? 0 });
      return { time: fight.time, over: fight.over };
    },
    // Each time ends by reading one point back, because only that waits for the card to finish.
    bench(scene, frames) {
      const gl = picture.renderer.getContext();
      const point = new Uint8Array(4);
      const times = [];
      for (let i = 0; i < frames + 20; i++) {
        const from = performance.now();
        stage({ ...scene, time: scene.time + i * 0.001 });
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point);
        if (i >= 20) times.push(performance.now() - from);
      }
      return { times, lines: picture.uniforms.uLineCount.value };
    },
    probe(lamp, points) {
      held = true;
      const { renderer, scene, room, uniforms } = picture;
      const size = 512;
      const half = 9;
      const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 10);
      camera.position.set(0, 3.9, 0);
      camera.rotation.set(-Math.PI / 2, 0, 0);
      const target = new WebGLRenderTarget(size, size);
      setLines(uniforms, []);
      setPoints(uniforms, [{ at: lamp, colour: [60, 60, 60], size: 0.1 }]);
      room.ceiling.visible = false;
      room.material.uniforms.uProbe.value = 1;
      const others = scene.children.filter((child) => child !== room.group && child.visible);
      for (const child of others) child.visible = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(size * size * 4);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      renderer.setRenderTarget(null);
      for (const child of others) child.visible = true;
      room.ceiling.visible = true;
      room.material.uniforms.uProbe.value = 0;
      target.dispose();
      held = false;
      return points.map(([x, z]) => {
        const px = Math.floor(((x + half) / (2 * half)) * size);
        const py = size - 1 - Math.floor(((z + half) / (2 * half)) * size);
        return pixels[(py * size + px) * 4];
      });
    },
  };

  return hook;
}
