import { SEED } from '../../src/sim/feel.js';
import { createFight } from '../../src/sim/fight.js';
import { READING_ROOM } from '../../src/sim/levels/reading-room.js';
import { createCues } from '../../src/sound/cues.js';
import { shortestWin } from '../fights.mjs';
import { GAME } from '../serve-frame.mjs';
import { db, eachSound, LEVELS, loudOf, peakOf, render, RATE, truePeakOf } from './sound.mjs';

const MOST_TRUE_PEAK = 10 ** (-1 / 20);
const AIR_UNDER = 30;
const RUSTLE_UNDER = 12;
const TICK_UNDER = [21, 27];

const SECONDS_TO_40_DB_DOWN = {
  flutter: [0.1, 0.25], thud: [0.08, 0.23], pick: [0.04, 0.13], rustle: [0.3, 0.56], rest: [0.15, 0.37], tick: [0.01, 0.08],
};

function tickAtStart() {
  const fight = createFight(READING_ROOM, SEED);
  const cues = createCues();
  const { x, z } = fight.player;
  const shown = { fight, x, z, yaw: 0, time: 0 };
  cues(shown);
  return cues({ ...shown, time: 1.01 }).find((cue) => cue.name === 'tick');
}

const under = (one, shot) => 20 * Math.log10(loudOf(shot) / loudOf(one));

async function balance(page, out) {
  const made = {};
  for (const [name, [, most]] of Object.entries(SECONDS_TO_40_DB_DOWN)) made[name] = await render(page, { kind: 'cues', cues: [[0, { name }]], seconds: most + 0.2 });
  eachSound(made, out, SECONDS_TO_40_DB_DOWN);
  const shot = await render(page, { kind: 'cues', cues: [[0, { name: 'shot' }]], seconds: 0.6 });
  const roll = await render(page, { kind: 'bed', name: 'roll', seconds: 4 });
  const rails = await render(page, { kind: 'bed', name: 'rails', seconds: 4 });
  const air = await render(page, { kind: 'bed', name: 'air', seconds: 8.5 });
  const tick = await render(page, { kind: 'cues', cues: [[0, tickAtStart()]], seconds: 0.3 });
  const louder = Object.entries({ ...made, rails, air }).filter(([, one]) => loudOf(one) >= loudOf(shot) || peakOf(one) >= peakOf(shot)).map(([name]) => name);
  out.expect('every sound of the reading room is under the own shot', !louder.length, louder.join(', '), LEVELS);
  out.expect('the stacks on their rails are no louder than the train rolling', peakOf(rails) > 0.01 && loudOf(rails) <= loudOf(roll), `rails ${db(loudOf(rails))}, train ${db(loudOf(roll))}`, LEVELS);
  out.expect(`the air of the room is heard and lies ${AIR_UNDER} dB under the shot`, peakOf(air) > 0.001 && under(air, shot) >= AIR_UNDER, `${under(air, shot).toFixed(0)} dB under, peak ${peakOf(air).toFixed(4)}`, LEVELS);
  out.expect(`loose pages are quiet, ${RUSTLE_UNDER} dB under the shot`, under(made.rustle, shot) >= RUSTLE_UNDER, `${under(made.rustle, shot).toFixed(0)} dB under`, LEVELS);
  const far = under(tick, shot);
  out.expect(`the clock from the start place ticks ${TICK_UNDER.join(' to ')} dB under the shot`, far >= TICK_UNDER[0] && far <= TICK_UNDER[1], `${far.toFixed(1)} dB under`, `${LEVELS}, the tick`);
  out.note(`reading room, loudest twentieth under the shot: ${Object.entries({ ...made, tickFromStart: tick, rails, air }).map(([name, one]) => `${name} ${under(one, shot).toFixed(1)} dB`).join(', ')}`);
}

async function wholeFight(page, out) {
  const win = shortestWin(24, READING_ROOM);
  const made = await render(page, { kind: 'fight', inputs: win.inputs });
  const { names, replayFrom } = made;
  const peak = truePeakOf(made);
  out.expect('a won fight of the reading room and its replay stay at or under -1 dB of true peak', peak <= MOST_TRUE_PEAK, `true peak ${db(peak)}`, LEVELS);
  out.expect('at most 24 voices at once in the reading room', made.most <= 24, `${made.most} voices`, 'see MOST_VOICES in src/sound/mixer.js');
  const ticks = 2 * Math.floor(win.time) - 2;
  const heardTwice = made.ended === 'after' && names.shatter === 18 && names.rest === 2 && !names.doors && names.flutter >= 2 && names.tick >= ticks;
  out.expect('heard twice, as fought and as replayed: eighteen shatters, the stacks coming to rest, the book and the clock, no doors', heardTwice, `${names.shatter} shatters, ${names.rest} rests, ${names.flutter} flutters, ${names.tick} ticks (at least ${ticks}), ${names.doors ?? 0} doors, ended in ${made.ended}`, 'see cues() in src/sound/cues.js');
  const at = Math.round(replayFrom * RATE);
  const halves = [loudOf(made, 0, at), loudOf(made, at)];
  out.expect('the replay of the reading room is as loud as the fight', replayFrom > 0 && halves[1] > halves[0] * 0.7 && halves[1] < halves[0] * 1.4, `loudest ${db(halves[0])} and ${db(halves[1])}`, 'see paceOf in src/sound/cues.js');
  out.note(`reading room fight: ${(made.left.length / RATE).toFixed(1)} s, replay from ${replayFrom?.toFixed(1)} s, ${made.most} voices at most, ${Object.entries(names).map(([name, count]) => `${count} ${name}`).join(', ')}`);
}

export async function noon(open, out) {
  const page = await open(`${GAME}#check&2`);
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__afterglow.hold(true));
  await balance(page, out);
  await wholeFight(page, out);
}
