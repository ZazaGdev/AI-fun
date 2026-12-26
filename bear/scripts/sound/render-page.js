// The page of render.mjs: the day is stepped as the sound is made, by stopping the offline context again and again.
import { createDay } from '../../src/day/day.js';
import { STEPS_PER_SECOND } from '../../src/day/numbers.js';
import { poseAt } from '../../src/play/pose.js';
import { bedsOf, createCues, insideOf } from '../../src/sound/levels.js';
import { createMixer, filesFor } from '../../src/sound/mixer.js';
import { madeUpPlayer } from '../../tests/player.js';

const RATE = 48000;
const SEED = 3;
const TICK = 4;
const NEXT_MORNING = 5;

// The day of the film: its clicks and looks at the steps where they were.
function playedDay({ seed, presses, looks, steps }) {
  const game = createDay({ seed, day: 1, hazards: false });
  const at = new Map(presses.map((press) => [press.step, press]));
  let n = 0;
  return () => {
    const press = at.get(n);
    const look = { yaw: looks[Math.min(looks.length - 1, Math.floor((n * looks.length) / steps))] };
    n++;
    const events = game.step(press ? { yaw: press.yaw, pitch: press.pitch, press: true } : {});
    return { events, state: game.state, look };
  };
}

function dayOf() {
  const player = madeUpPlayer(SEED);
  let game = createDay({ seed: SEED, day: 1, hazards: false });
  return () => {
    if (game.state.phase === 'card') game = createDay({ seed: SEED, day: game.state.day + 1, hazards: false });
    const events = game.step(player(game.state));
    return { events, state: game.state };
  };
}

function stepsOfADay() {
  const step = dayOf();
  let steps = 0;
  for (let next = 0; next < NEXT_MORNING * STEPS_PER_SECOND; steps++) if (step().state.day > 1) next++;
  return steps;
}

window.render = async (played) => {
  const ticks = Math.ceil((played?.steps ?? stepsOfADay()) / TICK);
  const context = new OfflineAudioContext(2, Math.ceil((ticks * TICK * RATE) / STEPS_PER_SECOND), RATE);
  const buffers = new Map(await Promise.all(filesFor().map(async ([name, url]) => [name, await context.decodeAudioData(await (await fetch(url)).arrayBuffer())])));
  const mixer = createMixer({ context, buffers });
  const made = createCues();
  const step = played ? playedDay(played) : dayOf();
  const phases = [];
  const cues = [];
  let done = 0;
  const tick = () => {
    let state;
    let pose;
    for (let i = 0; i < TICK; i++) {
      const now = step();
      state = now.state;
      pose = poseAt(state);
      const time = done++ / STEPS_PER_SECOND;
      if (phases.at(-1)?.phase !== state.phase && state.phase !== 'card') phases.push({ phase: state.phase, day: state.day, from: time });
      for (const cue of made.take(state, now.events, pose, now.look)) {
        mixer.once(cue);
        cues.push({ time, name: cue.name, gain: cue.gain });
      }
    }
    mixer.update(bedsOf(state, pose, made.excited(state.time)), insideOf(pose.head.s));
  };
  tick();
  for (let n = 1; n < ticks; n++) {
    context.suspend((n * TICK) / STEPS_PER_SECOND).then(() => {
      tick();
      context.resume();
    });
  }
  const sound = await context.startRendering();
  const [left, right] = [sound.getChannelData(0), sound.getChannelData(1)];
  const whole = new Int16Array(sound.length * 2);
  for (let i = 0; i < sound.length; i++) {
    whole[i * 2] = Math.max(-1, Math.min(1, left[i])) * 32767;
    whole[i * 2 + 1] = Math.max(-1, Math.min(1, right[i])) * 32767;
  }
  const url = await new Promise((read) => {
    const reader = new FileReader();
    reader.onload = () => read(reader.result);
    reader.readAsDataURL(new Blob([whole]));
  });
  return { rate: RATE, pcm: url.slice(url.indexOf(',') + 1), phases, cues };
};
