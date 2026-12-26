import { PAGE } from './play/loop.js';
import { createReplay } from './play/replay.js';
import { BOTS, SEED, STEP } from './sim/feel.js';
import { createFight } from './sim/fight.js';
import { renderBed, renderCues, renderFight } from './sound/render.js';

export function createCheckHook({ game, picture, sound, input, ui, restarted }) {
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

  // A view from somewhere else than the player's own eyes gets no marks at the edge, which would mean nothing there.
  const draw = (shown, view = {}) => {
    held = true;
    const mode = view.mode ?? 'playing';
    ui.show(mode, view.score, sound.on, game.level, game.following);
    if (mode === 'page') ui.page(PAGE.up + PAGE.stays / 2);
    ui.hand(mode === 'playing', shown.fight.player.held);
    document.body.dataset.mode = mode;
    picture.render({ ...shown, ...view.camera, time: view.time ?? shown.time }, { cold: view.cold ?? 0, armed: view.armed ?? true, warn: view.warn ?? !view.camera });
  };

  const fightAt = (inputs, step) => {
    const fight = createFight(game.level, SEED);
    for (let i = 0; i < step && i < inputs.length; i++) fight.step(inputs[i]);
    const last = inputs[Math.min(step, inputs.length) - 1] ?? { yaw: 0, pitch: 0 };
    return {
      fight, time: fight.time, x: fight.player.x, z: fight.player.z, yaw: last.yaw, pitch: last.pitch,
      bots: fight.bots.map(({ x, z }) => ({ x, z })), guns: fight.guns.map(({ id, at }) => ({ id, at: [...at] })),
    };
  };

  // As whole numbers in one string, because an array of numbers is far too slow to hand over to the check.
  const packed = (left, right) => new Promise((done) => {
    const both = new Int16Array(left.length * 2);
    for (let i = 0; i < left.length; i++) {
      both[i * 2] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
      both[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
    }
    const reader = new FileReader();
    reader.onload = () => done(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.readAsDataURL(new Blob([both]));
  });

  window.__afterglow = {
    async render({ kind, ...job }) {
      const made = kind === 'fight' ? await renderFight({ ...job, level: game.level, follow: (shown) => picture.follow(shown) })
        : await (kind === 'bed' ? renderBed : renderCues)(job);
      const { left, right, ...told } = made;
      return { ...told, data: await packed(left, right) };
    },
    state() {
      const { fight, first, replay } = { fight: game.fight, first: game.first, replay: game.replay };
      return {
        mode: game.mode,
        steps: fight.steps,
        time: fight.time,
        player: { x: first.player.x, z: first.player.z, yaw: first.player.yaw },
        held: fight.player.held?.rounds ?? null,
        kind: fight.player.held?.kind ?? null,
        at: { x: fight.player.x, z: fight.player.z },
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
        programs: picture.renderer.info.programs.length,
        level: game.level.name,
        builds: picture.builds,
      };
    },
    events: (which) => JSON.stringify(which === 'first' ? game.first.events : game.replay?.fight.events),
    // So that a check that walks about by real keys is not shot on its way, which would depend on its timing.
    calm(away = false) {
      const fight = game.first;
      // Behind the panels of the reading room, or one who walks past him is shoved.
      for (const [i, bot] of fight.bots.entries()) Object.assign(bot, { state: 'wait', timer: 1e9 }, away ? { x: i % 2 ? -7.8 : 7.8, z: -7.9 } : {});
      Object.assign(fight, { arrived: game.level.arrivals.length, waiting: [], bullets: [] });
    },
    stand(x, z) { Object.assign(game.first.player, { x, z }); },
    handsEmpty() { game.first.player.held = null; },
    // How many of a place's instanced things are drawn, for what a screenshot cannot count.
    drawn: (name) => picture.drawn(game.level, name),
    // Little enough to be asked in every picture without costing one.
    frameState: () => ({ mode: game.mode, steps: game.fight.steps, opacity: Number(document.querySelector('.screen.page').style.opacity || 0) }),
    emptyHanded() { game.first.player.held = { kind: 'gun', rounds: 0 }; },
    shootFrom(from) {
      const { x, z } = game.first.player;
      const far = Math.hypot(x - from[0], z - from[2]);
      game.first.shoot(game.first.bots[0].id, from, [(x - from[0]) / far, 0, (z - from[2]) / far], BOTS.bulletSpeed);
    },
    unlikeNew() {
      const of = (fight) => ['time', 'steps', 'player', 'bots', 'bullets', 'guns', 'boxes', 'events', 'over'].map((key) => [key, JSON.stringify(fight[key])]);
      const fresh = new Map(of(createFight(game.level, SEED)));
      return of(game.first).filter(([key, value]) => fresh.get(key) !== value).map(([key]) => key);
    },
    play(inputs) {
      fed = inputs;
      game.restart();
      game.begin();
    },
    stopFeeding() { fed = null; },
    hold(value) { held = value; },
    async loseCard() {
      const lose = picture.renderer.getContext().getExtension('WEBGL_lose_context');
      const told = (name) => new Promise((done) => picture.renderer.domElement.addEventListener(name, done, { once: true }));
      const lost = told('webglcontextlost');
      lose.loseContext();
      await lost;
      // Restoring is refused until the loss has been dealt with.
      await new Promise((done) => setTimeout(done, 100));
      const back = told('webglcontextrestored');
      lose.restoreContext();
      await back;
    },
    moment(inputs, step, view) {
      const shown = fightAt(inputs, step);
      draw(shown, view);
      return { time: shown.time, over: shown.fight.over };
    },
    replayed(inputs, clock, mode = 'replay') {
      const replay = createReplay(inputs, SEED, game.level);
      replay.advance(clock);
      // Or a still would show marks in a replay, or a hand after it, which the page never does.
      draw(replay.shown(), { mode, warn: false, armed: mode === 'replay', score: { real: inputs.length * STEP, light: replay.fight.wonAt ?? replay.fight.time } });
    },
    // Each time ends by reading one point back, because only that waits for the card to finish.
    bench(inputs, step, view, frames) {
      const gl = picture.renderer.getContext();
      const point = new Uint8Array(4);
      const shown = fightAt(inputs, step);
      const from = view?.time ?? shown.time;
      const times = [];
      for (let i = 0; i < frames + 30; i++) {
        const start = performance.now();
        draw(shown, { ...view, time: from + i * 0.0005 });
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point);
        if (i >= 30) times.push(performance.now() - start);
      }
      const { calls, triangles } = picture.renderer.info.render;
      return { times, calls, triangles, ...picture.count() };
    },
    // The warm-up is drawn before the fall, or the picture that makes the pieces would be among those thrown away.
    benchHit(inputs, step, view, from, frames) {
      const gl = picture.renderer.getContext();
      const point = new Uint8Array(4);
      const shown = fightAt(inputs, step);
      const timed = (time) => {
        const start = performance.now();
        draw(shown, { ...view, time });
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point);
        return performance.now() - start;
      };
      for (let i = 30; i > 0; i--) timed(from - i / 60);
      return Array.from({ length: frames }, (_, i) => timed(from + i / 60));
    },
  };

  return hook;
}
